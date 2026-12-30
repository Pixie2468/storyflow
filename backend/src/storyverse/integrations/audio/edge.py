"""Free Microsoft Edge Neural TTS adapter with native Hindi, Indian-English, and Gujarati voices.

Zero API key, $0 cost, works identically in local Docker and Vercel serverless.
Encodes subtle pitch/rate shifts inside virtual voice IDs (e.g.
`hi-IN-MadhurNeural|pitch=-18Hz,rate=-4%`) so multiple characters of the SAME
gender sound distinct — and a male character NEVER gets a female voice.
"""

from __future__ import annotations

import asyncio
import logging

import edge_tts

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaGenerationError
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

logger = logging.getLogger(__name__)

# Distinct character voice pools split STRICTLY by language AND gender!
ENGLISH_IN_MALE_POOL: tuple[str, ...] = (
    "en-IN-PrabhatNeural",
    "en-IN-PrabhatNeural|pitch=-18Hz,rate=-4%",
    "en-IN-PrabhatNeural|pitch=+14Hz,rate=+5%",
    "en-IN-PrabhatNeural|pitch=-8Hz,rate=+4%",
)
ENGLISH_IN_FEMALE_POOL: tuple[str, ...] = (
    "en-IN-NeerjaExpressiveNeural",
    "en-IN-NeerjaNeural",
    "en-IN-NeerjaNeural|pitch=+14Hz,rate=+5%",
    "en-IN-NeerjaNeural|pitch=-14Hz,rate=-3%",
)

HINDI_MALE_POOL: tuple[str, ...] = (
    "hi-IN-MadhurNeural",
    "hi-IN-MadhurNeural|pitch=-18Hz,rate=-4%",
    "hi-IN-MadhurNeural|pitch=+14Hz,rate=+5%",
    "hi-IN-MadhurNeural|pitch=-8Hz,rate=+4%",
)
HINDI_FEMALE_POOL: tuple[str, ...] = (
    "hi-IN-SwaraNeural",
    "hi-IN-SwaraNeural|pitch=+14Hz,rate=+5%",
    "hi-IN-SwaraNeural|pitch=-14Hz,rate=-4%",
    "hi-IN-SwaraNeural|pitch=+8Hz,rate=-2%",
)

GUJARATI_MALE_POOL: tuple[str, ...] = (
    "gu-IN-NiranjanNeural",
    "gu-IN-NiranjanNeural|pitch=-18Hz,rate=-4%",
    "gu-IN-NiranjanNeural|pitch=+14Hz,rate=+5%",
    "gu-IN-NiranjanNeural|pitch=-8Hz,rate=+4%",
)
GUJARATI_FEMALE_POOL: tuple[str, ...] = (
    "gu-IN-DhwaniNeural",
    "gu-IN-DhwaniNeural|pitch=+14Hz,rate=+5%",
    "gu-IN-DhwaniNeural|pitch=-14Hz,rate=-4%",
    "gu-IN-DhwaniNeural|pitch=+8Hz,rate=-2%",
)

EDGE_VOICES: tuple[VoiceOption, ...] = (
    # English (Indian accent)
    VoiceOption("en-IN-PrabhatNeural", "Prabhat (Indian English · Hero)", "male", "Warm Indian-English male", "edge", "en-IN"),
    VoiceOption("en-IN-PrabhatNeural|pitch=-18Hz,rate=-4%", "Prabhat Deep (Uncle / Boss)", "male", "Deep Indian-English male", "edge", "en-IN"),
    VoiceOption("en-IN-PrabhatNeural|pitch=+14Hz,rate=+5%", "Prabhat Young (Friend / Boy)", "male", "Youthful Indian-English male", "edge", "en-IN"),
    VoiceOption("en-IN-NeerjaExpressiveNeural", "Neerja Expressive (Indian English · Lead)", "female", "Lively Indian-English female", "edge", "en-IN"),
    VoiceOption("en-IN-NeerjaNeural", "Neerja (Indian English · Natural)", "female", "Natural Indian-English female", "edge", "en-IN"),
    VoiceOption("en-IN-NeerjaNeural|pitch=-14Hz,rate=-3%", "Neerja Warm (Mom / Elder)", "female", "Warm mature Indian-English female", "edge", "en-IN"),
    # Hindi
    VoiceOption("hi-IN-MadhurNeural", "Madhur (Hindi · Hero)", "male", "Natural Bollywood Hindi male", "edge", "hi-IN"),
    VoiceOption("hi-IN-MadhurNeural|pitch=-18Hz,rate=-4%", "Madhur Deep (Chacha / Villain)", "male", "Deep Hindi male", "edge", "hi-IN"),
    VoiceOption("hi-IN-MadhurNeural|pitch=+14Hz,rate=+5%", "Madhur Young (Dost / Boy)", "male", "Energetic Hindi male", "edge", "hi-IN"),
    VoiceOption("hi-IN-SwaraNeural", "Swara (Hindi · Lead)", "female", "Expressive Hindi female", "edge", "hi-IN"),
    VoiceOption("hi-IN-SwaraNeural|pitch=+14Hz,rate=+5%", "Swara Young (Girl / Sister)", "female", "Lively Hindi female", "edge", "hi-IN"),
    VoiceOption("hi-IN-SwaraNeural|pitch=-14Hz,rate=-4%", "Swara Warm (Maa / Dadi)", "female", "Warm mature Hindi female", "edge", "hi-IN"),
    # Gujarati
    VoiceOption("gu-IN-NiranjanNeural", "Niranjan (Gujarati · Hero)", "male", "Natural Gujarati male", "edge", "gu-IN"),
    VoiceOption("gu-IN-NiranjanNeural|pitch=-18Hz,rate=-4%", "Niranjan Deep (Kaka / Elder)", "male", "Deep Gujarati male", "edge", "gu-IN"),
    VoiceOption("gu-IN-NiranjanNeural|pitch=+14Hz,rate=+5%", "Niranjan Young (Friend / Boy)", "male", "Energetic Gujarati male", "edge", "gu-IN"),
    VoiceOption("gu-IN-DhwaniNeural", "Dhwani (Gujarati · Lead)", "female", "Natural Gujarati female", "edge", "gu-IN"),
    VoiceOption("gu-IN-DhwaniNeural|pitch=+14Hz,rate=+5%", "Dhwani Young (Girl / Sister)", "female", "Lively Gujarati female", "edge", "gu-IN"),
    VoiceOption("gu-IN-DhwaniNeural|pitch=-14Hz,rate=-4%", "Dhwani Warm (Baa / Elder)", "female", "Warm mature Gujarati female", "edge", "gu-IN"),
)

_VOICE_GENDER_MAP: dict[str, str] = {v.id: v.gender for v in EDGE_VOICES}


def normalize_language_code(language: str | None) -> str:
    low = (language or "").strip().lower()
    if low in {"hindi", "hi", "hi-in", "hinglish"}:
        return "hi-IN"
    if low in {"gujarati", "gu", "gu-in", "guj"}:
        return "gu-IN"
    return "en-IN"


def get_edge_voice_pools(language: str | None) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """Return `(male_pool, female_pool)` strictly matched to the story's language."""
    code = normalize_language_code(language)
    if code == "hi-IN":
        return HINDI_MALE_POOL, HINDI_FEMALE_POOL
    if code == "gu-IN":
        return GUJARATI_MALE_POOL, GUJARATI_FEMALE_POOL
    return ENGLISH_IN_MALE_POOL, ENGLISH_IN_FEMALE_POOL


def infer_edge_voice_gender(voice_id: str | None) -> str | None:
    if not voice_id:
        return None
    if voice_id in _VOICE_GENDER_MAP:
        return _VOICE_GENDER_MAP[voice_id]
    base = voice_id.split("|", 1)[0].strip()
    if base in _VOICE_GENDER_MAP:
        return _VOICE_GENDER_MAP[base]
    low = base.lower()
    if any(m in low for m in ("madhur", "prabhat", "niranjan")):
        return "male"
    if any(f in low for f in ("swara", "neerja", "dhwani")):
        return "female"
    return None


def parse_edge_voice_spec(voice_id: str) -> tuple[str, str, str]:
    """Split `base_voice|pitch=+10Hz,rate=+5%` into `(base_voice, pitch, rate)`."""
    if "|" not in voice_id:
        return voice_id.strip(), "+0Hz", "+0%"
    base, opts = voice_id.split("|", 1)
    pitch = "+0Hz"
    rate = "+0%"
    for part in opts.split(","):
        if "=" not in part:
            continue
        k, v = part.split("=", 1)
        k = k.strip().lower()
        v = v.strip()
        if k == "pitch" and v:
            pitch = v
        elif k == "rate" and v:
            rate = v
    return base.strip(), pitch, rate


class EdgeAudioProvider(AudioProvider):
    """Free neural TTS adapter powered by Microsoft Edge voices (`edge-tts`)."""

    def __init__(self, app_settings: Settings = settings) -> None:
        self._default_voice = app_settings.edge_tts_default_voice.strip() or "en-IN-PrabhatNeural"
        self._max_chars = min(1950, max(200, app_settings.audio_max_chars_per_chunk))
        self._max_retries = max(1, app_settings.ai_max_retries)

    @property
    def provider_name(self) -> str:
        return "edge"

    @property
    def default_voice(self) -> str:
        return self._default_voice

    def list_voices(self) -> list[VoiceOption]:
        return list(EDGE_VOICES)

    def _resolve_voice(self, voice: str | None) -> str:
        cand = (voice or self._default_voice).strip()
        base = cand.split("|", 1)[0]
        if base.endswith("Neural") and "-" in base:
            return cand
        return self._default_voice

    async def _speak_chunk(self, *, text: str, voice_spec: str) -> bytes:
        base_voice, pitch, rate = parse_edge_voice_spec(voice_spec)
        last_exc: Exception | None = None
        for attempt in range(self._max_retries + 1):
            try:
                comm = edge_tts.Communicate(text=text, voice=base_voice, pitch=pitch, rate=rate)
                buf = bytearray()
                async for item in comm.stream():
                    if item.get("type") == "audio":
                        data = item.get("data")
                        if isinstance(data, (bytes, bytearray)):
                            buf.extend(data)
                if not buf:
                    raise MediaGenerationError(f"Edge TTS returned empty audio for voice '{base_voice}'.")
                return bytes(buf)
            except Exception as exc:
                last_exc = exc
                if attempt < self._max_retries:
                    await asyncio.sleep(1.0 * (attempt + 1))
                    continue
        raise MediaGenerationError(
            f"Edge TTS failed ({base_voice}): {last_exc}",
            details={"provider": self.provider_name, "voice": base_voice},
        ) from last_exc

    async def synthesize(
        self,
        request: AudioSynthesisRequest,
    ) -> AudioSynthesisResult:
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

        async def _run(idx: int, voice_spec: str, chunk: str) -> tuple[int, bytes, str]:
            async with sem:
                raw = await self._speak_chunk(text=chunk, voice_spec=voice_spec)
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
            model=base_default.split("|", 1)[0],
            estimated_duration_seconds=estimate_speech_duration_seconds(combined_text, wpm=145.0),
            character_count=len(combined_text),
            chunk_count=len(tasks),
        )
