"""Sarvam AI Bulbul TTS adapter (Hindi, Gujarati, Indian English & Hinglish).

Uses `bulbul:v4-flash` by default: cheapest Sarvam tier (~₹2.00 / 1,000 chars vs
₹3.00 for `bulbul:v3`), lowest latency (<250 ms), and 200+ expressive persona voices.
Virtual prosody specs (`kabir_hi_conversational|pace=1.12`) let emotion tags
modulate delivery speed without changing the character's speaker identity.
"""

from __future__ import annotations

import asyncio
import base64
import logging

import httpx

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError, MediaGenerationError
from storyverse.integrations.audio.base import (
    AudioProvider,
    AudioSynthesisRequest,
    AudioSynthesisResult,
    VoiceOption,
    estimate_speech_duration_seconds,
    merge_adjacent_segments,
    split_text_into_chunks,
    strip_id3v2_header,
)
from storyverse.integrations.audio.edge import normalize_language_code

logger = logging.getLogger(__name__)

# Verified live against `POST https://api.sarvam.ai/text-to-speech` (bulbul:v4-flash).
ENGLISH_IN_MALE_POOL: tuple[str, ...] = (
    "shubh_en_narration",
    "dev_en_conversational",
    "rohan_en_recovery",
    "varun_en_suspense",
    "rustom_en_suspense",
    "girish_en_documentary",
    "sunny_en_social",
    "shubh_en_audiobook",
)
ENGLISH_IN_FEMALE_POOL: tuple[str, ...] = (
    "aditi_en_stories",
    "chandrika_en_stories",
    "ishita_en_stories",
    "simran_en_narration",
    "simran_en_conversation",
    "aparna_en_companion",
    "roopa_en_conversational",
    "shalini_en_companion",
)

HINDI_MALE_POOL: tuple[str, ...] = (
    "shubh_hi_stories_dramatic",
    "kabir_hi_conversational",
    "aditya_hi_conversational",
    "aayan_hi_conversational",
    "rahul_hi_conversational",
    "advait_hi_character",
    "ashok_hi_character",
    "mukul_hi_suspense",
    "ratan_hi_latenight_warm",
    "amit_hi_conversational",
)
HINDI_FEMALE_POOL: tuple[str, ...] = (
    "roopa_hi_narration",
    "simran_hi_narration",
    "kavya_hi_conversational",
    "ritu_hi_conversation",
    "priya_hi_recovery",
    "shreya_hi_conversational",
    "sanchita_hi_romantic",
    "shalini_hi_companion",
    "tanya_hi_narration",
    "chhavi_hi_kids",
)

GUJARATI_MALE_POOL: tuple[str, ...] = (
    "bhavik_gu_conversation",
    "shubh_enhi_companion",
)
GUJARATI_FEMALE_POOL: tuple[str, ...] = (
    "pooja_gu_conversational",
    "pooja_gu_customer",
)

SARVAM_VOICES: tuple[VoiceOption, ...] = (
    # English (Indian)
    VoiceOption("shubh_en_narration", "Shubh Narration (English · Hero)", "male", "Warm storytelling narrator", "sarvam", "en-IN"),
    VoiceOption("dev_en_conversational", "Dev (English · Natural)", "male", "Conversational male", "sarvam", "en-IN"),
    VoiceOption("rohan_en_recovery", "Rohan (English · Calm)", "male", "Gentle calm male", "sarvam", "en-IN"),
    VoiceOption("varun_en_suspense", "Varun Suspense (English · Deep)", "male", "Dramatic thriller male", "sarvam", "en-IN"),
    VoiceOption("rustom_en_suspense", "Rustom (English · Villain)", "male", "Deep suspenseful male", "sarvam", "en-IN"),
    VoiceOption("girish_en_documentary", "Girish (English · Documentary)", "male", "Authoritative mature male", "sarvam", "en-IN"),
    VoiceOption("sunny_en_social", "Sunny (English · Young)", "male", "Energetic youthful male", "sarvam", "en-IN"),
    VoiceOption("aditi_en_stories", "Aditi Stories (English · Lead)", "female", "Expressive story narrator", "sarvam", "en-IN"),
    VoiceOption("chandrika_en_stories", "Chandrika Stories (English)", "female", "Warm classic female", "sarvam", "en-IN"),
    VoiceOption("ishita_en_stories", "Ishita Stories (English)", "female", "Lively youthful female", "sarvam", "en-IN"),
    VoiceOption("simran_en_narration", "Simran Narration (English)", "female", "Crisp modern female", "sarvam", "en-IN"),
    VoiceOption("aparna_en_companion", "Aparna (English · Warm)", "female", "Soft friendly female", "sarvam", "en-IN"),
    # Hindi
    VoiceOption("shubh_hi_stories_dramatic", "Shubh Dramatic (Hindi · Narrator)", "male", "Cinematic Bollywood narrator", "sarvam", "hi-IN"),
    VoiceOption("kabir_hi_conversational", "Kabir (Hindi · Hero)", "male", "Natural expressive male", "sarvam", "hi-IN"),
    VoiceOption("aditya_hi_conversational", "Aditya (Hindi · Friendly)", "male", "Warm everyday Hindi male", "sarvam", "hi-IN"),
    VoiceOption("aayan_hi_conversational", "Aayan (Hindi · Young)", "male", "Youthful Hindi male", "sarvam", "hi-IN"),
    VoiceOption("rahul_hi_conversational", "Rahul (Hindi · Casual)", "male", "Conversational Hindi male", "sarvam", "hi-IN"),
    VoiceOption("advait_hi_character", "Advait Character (Hindi)", "male", "Animated character male", "sarvam", "hi-IN"),
    VoiceOption("ashok_hi_character", "Ashok Character (Hindi · Elder)", "male", "Mature dramatic male", "sarvam", "hi-IN"),
    VoiceOption("mukul_hi_suspense", "Mukul Suspense (Hindi · Villain)", "male", "Intense suspenseful male", "sarvam", "hi-IN"),
    VoiceOption("ratan_hi_latenight_warm", "Ratan Warm (Hindi · Deep)", "male", "Deep late-night storyteller", "sarvam", "hi-IN"),
    VoiceOption("roopa_hi_narration", "Roopa Narration (Hindi · Lead)", "female", "Rich storytelling female", "sarvam", "hi-IN"),
    VoiceOption("simran_hi_narration", "Simran Narration (Hindi)", "female", "Clear expressive female", "sarvam", "hi-IN"),
    VoiceOption("kavya_hi_conversational", "Kavya (Hindi · Natural)", "female", "Conversational Hindi female", "sarvam", "hi-IN"),
    VoiceOption("ritu_hi_conversation", "Ritu (Hindi · Lively)", "female", "Friendly lively female", "sarvam", "hi-IN"),
    VoiceOption("priya_hi_recovery", "Priya (Hindi · Gentle)", "female", "Soft empathetic female", "sarvam", "hi-IN"),
    VoiceOption("sanchita_hi_romantic", "Sanchita (Hindi · Soft)", "female", "Warm romantic female", "sarvam", "hi-IN"),
    VoiceOption("chhavi_hi_kids", "Chhavi (Hindi · Young/Kids)", "female", "Bright playful young voice", "sarvam", "hi-IN"),
    # Gujarati
    VoiceOption("bhavik_gu_conversation", "Bhavik (Gujarati · Hero)", "male", "Natural Gujarati male", "sarvam", "gu-IN"),
    VoiceOption("pooja_gu_conversational", "Pooja (Gujarati · Lead)", "female", "Natural Gujarati female", "sarvam", "gu-IN"),
    VoiceOption("pooja_gu_customer", "Pooja Soft (Gujarati)", "female", "Warm polite Gujarati female", "sarvam", "gu-IN"),
)

_SARVAM_VOICE_IDS: set[str] = {v.id for v in SARVAM_VOICES}
_SARVAM_GENDER_MAP: dict[str, str] = {v.id: v.gender for v in SARVAM_VOICES}
_KNOWN_MALE_NAMES: set[str] = {
    "shubh", "dev", "deven", "rohan", "varun", "rustom", "girish", "sunny", "sarang",
    "kabir", "aditya", "aayan", "rahul", "advait", "ashok", "mukul", "ratan", "amit",
    "manan", "sumit", "anand", "tarun", "mohit", "rehan", "ashwin", "kalpit", "nachiket",
    "ojas", "kunal", "mahesh", "mani", "bhavik", "aryaman", "chirag", "vaibhav", "vipul",
}
_KNOWN_FEMALE_NAMES: set[str] = {
    "aditi", "chandrika", "ishita", "simran", "aparna", "roopa", "shalini", "ritu",
    "neha", "kavya", "priya", "shreya", "sanchita", "tanya", "chhavi", "suhani",
    "pooja", "nupur", "shabana", "sarika", "suchitra", "shruti", "shilpa", "aarti",
    "suman", "vandana", "payal", "amelia", "sophia", "zarina",
}


def is_sarvam_voice(voice_id: str | None) -> bool:
    """Return True when a voice ID matches Sarvam's `<name>_<lang>_<style>` persona format."""
    if not voice_id:
        return False
    base = voice_id.split("|", 1)[0].strip().lower()
    if base in _SARVAM_VOICE_IDS:
        return True
    parts = base.split("_")
    return len(parts) >= 3 and parts[1] in {"en", "hi", "enhi", "gu", "bn", "mr", "ta", "te", "kn", "ml", "pa", "or"}


def get_sarvam_voice_pools(language: str | None) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """Return `(male_pool, female_pool)` strictly matched to the story's language."""
    code = normalize_language_code(language)
    if code == "hi-IN":
        return HINDI_MALE_POOL, HINDI_FEMALE_POOL
    if code == "gu-IN":
        return GUJARATI_MALE_POOL, GUJARATI_FEMALE_POOL
    return ENGLISH_IN_MALE_POOL, ENGLISH_IN_FEMALE_POOL


def infer_sarvam_voice_gender(voice_id: str | None) -> str | None:
    if not voice_id:
        return None
    base = voice_id.split("|", 1)[0].strip().lower()
    if base in _SARVAM_GENDER_MAP:
        return _SARVAM_GENDER_MAP[base]
    first = base.split("_", 1)[0]
    if first in _KNOWN_FEMALE_NAMES:
        return "female"
    if first in _KNOWN_MALE_NAMES:
        return "male"
    return None


def infer_sarvam_language_code(voice_id: str | None, fallback: str | None = None) -> str:
    """Infer BCP-47 language code (`en-IN` / `hi-IN` / `gu-IN`) from speaker ID."""
    if voice_id:
        base = voice_id.split("|", 1)[0].strip().lower()
        parts = base.split("_")
        if len(parts) >= 2:
            tok = parts[1]
            if tok == "gu":
                return "gu-IN"
            if tok in {"hi", "enhi"}:
                return "hi-IN"
            if tok == "en":
                return "en-IN"
    return normalize_language_code(fallback)


def parse_sarvam_voice_spec(voice_id: str) -> tuple[str, float]:
    """Split `kabir_hi_conversational|pace=1.12` into `(speaker, pace)`."""
    if "|" not in voice_id:
        return voice_id.strip(), 1.0
    base, opts = voice_id.split("|", 1)
    pace = 1.0
    for part in opts.split(","):
        if "=" not in part:
            continue
        k, v = part.split("=", 1)
        if k.strip().lower() == "pace":
            try:
                pace = max(0.5, min(2.0, float(v.strip())))
            except ValueError:
                pace = 1.0
    return base.strip(), pace


def apply_sarvam_prosody(
    voice_spec: str,
    *,
    rate_delta_pct: int = 0,
) -> str:
    """Map emotion/prosody rate deltas onto Sarvam's native `pace` parameter."""
    if rate_delta_pct == 0:
        return voice_spec
    base, pace = parse_sarvam_voice_spec(voice_spec)
    new_pace = max(0.65, min(1.55, round(pace * (1.0 + rate_delta_pct / 100.0), 2)))
    if abs(new_pace - 1.0) < 0.02:
        return base
    return f"{base}|pace={new_pace:.2f}"


class SarvamAudioProvider(AudioProvider):
    """Sarvam AI Bulbul TTS adapter (`bulbul:v4-flash` default for lowest cost + best Indic sync)."""

    def __init__(self, app_settings: Settings = settings) -> None:
        self._api_key = app_settings.sarvam_api_key.strip()
        self._base_url = app_settings.sarvam_base_url.strip().rstrip("/") or "https://api.sarvam.ai"
        self._model = app_settings.sarvam_tts_model.strip() or "bulbul:v4-flash"
        self._default_voice = app_settings.sarvam_default_voice.strip() or "shubh_en_narration"
        self._timeout = app_settings.audio_timeout_seconds
        self._max_chars = min(2200, max(200, app_settings.audio_max_chars_per_chunk))
        self._max_retries = max(1, app_settings.ai_max_retries)

    @property
    def provider_name(self) -> str:
        return "sarvam"

    @property
    def default_voice(self) -> str:
        return self._default_voice

    def list_voices(self) -> list[VoiceOption]:
        return list(SARVAM_VOICES)

    def _resolve_voice(self, voice: str | None) -> str:
        cand = (voice or self._default_voice).strip()
        if is_sarvam_voice(cand):
            return cand
        # Smooth migration if a story still carries an old Edge/Deepgram voice ID
        low = cand.lower()
        if low.startswith("gu-in-"):
            return "pooja_gu_conversational" if "dhwani" in low else "bhavik_gu_conversation"
        if low.startswith("hi-in-"):
            return "roopa_hi_narration" if "swara" in low else "shubh_hi_stories_dramatic"
        if low.startswith("en-in-"):
            return "aditi_en_stories" if "neerja" in low else "shubh_en_narration"
        return self._default_voice

    async def _speak_chunk(
        self,
        client: httpx.AsyncClient,
        *,
        text: str,
        voice_spec: str,
    ) -> bytes:
        speaker, pace = parse_sarvam_voice_spec(voice_spec)
        lang_code = infer_sarvam_language_code(speaker)
        payload = {
            "text": text,
            "language_code": lang_code,
            "model": self._model,
            "speaker": speaker,
            "pace": pace,
            "speech_sample_rate": 24000,
            "output_audio_codec": "mp3",
        }
        headers = {
            "Content-Type": "application/json",
            "api-subscription-key": self._api_key,
        }
        url = f"{self._base_url}/text-to-speech"
        last_exc: Exception | None = None
        for attempt in range(self._max_retries + 1):
            try:
                resp = await client.post(url, json=payload, headers=headers)
                if resp.status_code == 429 or resp.status_code >= 500:
                    raise MediaGenerationError(
                        f"Sarvam TTS temporary HTTP {resp.status_code}: {resp.text[:220]}"
                    )
                if resp.status_code >= 400:
                    raise MediaGenerationError(
                        f"Sarvam TTS HTTP {resp.status_code}: {resp.text[:300]}",
                        details={"provider": self.provider_name, "speaker": speaker, "model": self._model},
                    )
                data = resp.json()
                audios = data.get("audios") or []
                if not audios or not isinstance(audios[0], str):
                    raise MediaGenerationError(
                        f"Sarvam TTS returned empty audio for speaker '{speaker}'."
                    )
                raw = base64.b64decode(audios[0])
                if not raw:
                    raise MediaGenerationError(f"Sarvam TTS decoded empty audio for speaker '{speaker}'.")
                return raw
            except MediaGenerationError as exc:
                last_exc = exc
                if "HTTP 400" in str(exc) or "HTTP 401" in str(exc) or "HTTP 403" in str(exc):
                    raise
                if attempt < self._max_retries:
                    await asyncio.sleep(0.8 * (attempt + 1))
                    continue
            except Exception as exc:
                last_exc = exc
                if attempt < self._max_retries:
                    await asyncio.sleep(0.8 * (attempt + 1))
                    continue
        raise MediaGenerationError(
            f"Sarvam TTS failed ({speaker}, {self._model}): {last_exc}",
            details={"provider": self.provider_name, "speaker": speaker, "model": self._model},
        ) from last_exc

    async def synthesize(
        self,
        request: AudioSynthesisRequest,
    ) -> AudioSynthesisResult:
        if not self._api_key:
            raise MediaConfigurationError(
                "SARVAM_API_KEY is required when AUDIO_PROVIDER='sarvam'."
            )
        base_default = self._resolve_voice(request.default_voice)
        merged = merge_adjacent_segments(request.segments, base_default)
        if not merged:
            raise MediaGenerationError("Cannot synthesize audio from empty dialogue text.")

        tasks: list[tuple[int, str, str]] = []
        for seg in merged:
            voice_spec = self._resolve_voice(seg.voice)
            for chunk in split_text_into_chunks(seg.text, max_chars=self._max_chars):
                tasks.append((len(tasks), voice_spec, chunk))
        if not tasks:
            raise MediaGenerationError("Cannot synthesize audio from empty dialogue text.")

        sem = asyncio.Semaphore(4)
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            async def _run(idx: int, voice_spec: str, chunk: str) -> tuple[int, bytes, str]:
                async with sem:
                    raw = await self._speak_chunk(client, text=chunk, voice_spec=voice_spec)
                    return idx, raw, chunk

            completed = await asyncio.gather(*[_run(i, v, c) for i, v, c in tasks])

        completed.sort(key=lambda item: item[0])
        audio_parts: list[bytes] = []
        text_parts: list[str] = []
        for idx, raw, chunk in completed:
            audio_parts.append(raw if idx == 0 else strip_id3v2_header(raw))
            text_parts.append(chunk)

        combined_audio = b"".join(audio_parts)
        combined_text = " ".join(text_parts)
        return AudioSynthesisResult(
            data=combined_audio,
            content_type="audio/mpeg",
            extension="mp3",
            provider=self.provider_name,
            model=self._model,
            estimated_duration_seconds=estimate_speech_duration_seconds(combined_text, wpm=145.0),
            character_count=len(combined_text),
            chunk_count=len(tasks),
            word_timings=[],
        )
