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
# Uses gentle pitch/rate shifts so same-gender voices stay natural (never robotic/chipmunked).
ENGLISH_IN_MALE_POOL: tuple[str, ...] = (
    "en-IN-PrabhatNeural",
    "en-IN-PrabhatNeural|pitch=-10Hz,rate=-3%",
    "en-IN-PrabhatNeural|pitch=+9Hz,rate=+3%",
    "en-IN-PrabhatNeural|pitch=-5Hz,rate=+2%",
)
ENGLISH_IN_FEMALE_POOL: tuple[str, ...] = (
    "en-IN-NeerjaExpressiveNeural",
    "en-IN-NeerjaNeural",
    "en-IN-NeerjaNeural|pitch=+8Hz,rate=+3%",
    "en-IN-NeerjaNeural|pitch=-8Hz,rate=-2%",
)

HINDI_MALE_POOL: tuple[str, ...] = (
    "hi-IN-MadhurNeural",
    "hi-IN-MadhurNeural|pitch=-10Hz,rate=-3%",
    "hi-IN-MadhurNeural|pitch=+9Hz,rate=+3%",
    "hi-IN-MadhurNeural|pitch=-5Hz,rate=+2%",
)
HINDI_FEMALE_POOL: tuple[str, ...] = (
    "hi-IN-SwaraNeural",
    "hi-IN-SwaraNeural|pitch=+8Hz,rate=+3%",
    "hi-IN-SwaraNeural|pitch=-8Hz,rate=-2%",
    "hi-IN-SwaraNeural|pitch=+4Hz,rate=-2%",
)

GUJARATI_MALE_POOL: tuple[str, ...] = (
    "gu-IN-NiranjanNeural",
    "gu-IN-NiranjanNeural|pitch=-10Hz,rate=-3%",
    "gu-IN-NiranjanNeural|pitch=+9Hz,rate=+3%",
    "gu-IN-NiranjanNeural|pitch=-5Hz,rate=+2%",
)
GUJARATI_FEMALE_POOL: tuple[str, ...] = (
    "gu-IN-DhwaniNeural",
    "gu-IN-DhwaniNeural|pitch=+8Hz,rate=+3%",
    "gu-IN-DhwaniNeural|pitch=-8Hz,rate=-2%",
    "gu-IN-DhwaniNeural|pitch=+4Hz,rate=-2%",
)

EDGE_VOICES: tuple[VoiceOption, ...] = (
    # English (Indian accent)
    VoiceOption("en-IN-PrabhatNeural", "Prabhat (Indian English · Hero)", "male", "Warm Indian-English male", "edge", "en-IN"),
    VoiceOption("en-IN-PrabhatNeural|pitch=-10Hz,rate=-3%", "Prabhat Deep (Uncle / Boss)", "male", "Deep Indian-English male", "edge", "en-IN"),
    VoiceOption("en-IN-PrabhatNeural|pitch=+9Hz,rate=+3%", "Prabhat Young (Friend / Boy)", "male", "Youthful Indian-English male", "edge", "en-IN"),
    VoiceOption("en-IN-NeerjaExpressiveNeural", "Neerja Expressive (Indian English · Lead)", "female", "Lively Indian-English female", "edge", "en-IN"),
    VoiceOption("en-IN-NeerjaNeural", "Neerja (Indian English · Natural)", "female", "Natural Indian-English female", "edge", "en-IN"),
    VoiceOption("en-IN-NeerjaNeural|pitch=-8Hz,rate=-2%", "Neerja Warm (Mom / Elder)", "female", "Warm mature Indian-English female", "edge", "en-IN"),
    # Hindi
    VoiceOption("hi-IN-MadhurNeural", "Madhur (Hindi · Hero)", "male", "Natural Bollywood Hindi male", "edge", "hi-IN"),
    VoiceOption("hi-IN-MadhurNeural|pitch=-10Hz,rate=-3%", "Madhur Deep (Chacha / Villain)", "male", "Deep Hindi male", "edge", "hi-IN"),
    VoiceOption("hi-IN-MadhurNeural|pitch=+9Hz,rate=+3%", "Madhur Young (Dost / Boy)", "male", "Energetic Hindi male", "edge", "hi-IN"),
    VoiceOption("hi-IN-SwaraNeural", "Swara (Hindi · Lead)", "female", "Expressive Hindi female", "edge", "hi-IN"),
    VoiceOption("hi-IN-SwaraNeural|pitch=+8Hz,rate=+3%", "Swara Young (Girl / Sister)", "female", "Lively Hindi female", "edge", "hi-IN"),
    VoiceOption("hi-IN-SwaraNeural|pitch=-8Hz,rate=-2%", "Swara Warm (Maa / Dadi)", "female", "Warm mature Hindi female", "edge", "hi-IN"),
    # Gujarati
    VoiceOption("gu-IN-NiranjanNeural", "Niranjan (Gujarati · Hero)", "male", "Natural Gujarati male", "edge", "gu-IN"),
    VoiceOption("gu-IN-NiranjanNeural|pitch=-10Hz,rate=-3%", "Niranjan Deep (Kaka / Elder)", "male", "Deep Gujarati male", "edge", "gu-IN"),
    VoiceOption("gu-IN-NiranjanNeural|pitch=+9Hz,rate=+3%", "Niranjan Young (Friend / Boy)", "male", "Energetic Gujarati male", "edge", "gu-IN"),
    VoiceOption("gu-IN-DhwaniNeural", "Dhwani (Gujarati · Lead)", "female", "Natural Gujarati female", "edge", "gu-IN"),
    VoiceOption("gu-IN-DhwaniNeural|pitch=+8Hz,rate=+3%", "Dhwani Young (Girl / Sister)", "female", "Lively Gujarati female", "edge", "gu-IN"),
    VoiceOption("gu-IN-DhwaniNeural|pitch=-8Hz,rate=-2%", "Dhwani Warm (Baa / Elder)", "female", "Warm mature Gujarati female", "edge", "gu-IN"),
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
    base, pitch, rate, _volume = parse_edge_voice_spec_full(voice_id)
    return base, pitch, rate


def parse_edge_voice_spec_full(voice_id: str) -> tuple[str, str, str, str]:
    """Split `base_voice|pitch=+10Hz,rate=+5%,volume=-10%` into `(base, pitch, rate, volume)`."""
    if "|" not in voice_id:
        return voice_id.strip(), "+0Hz", "+0%", "+0%"
    base, opts = voice_id.split("|", 1)
    pitch = "+0Hz"
    rate = "+0%"
    volume = "+0%"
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
        elif k == "volume" and v:
            volume = v
    return base.strip(), pitch, rate, volume


def _parse_signed_int(raw: str, suffix: str) -> int:
    s = raw.strip().removesuffix(suffix).strip()
    try:
        return int(s)
    except ValueError:
        return 0


def apply_edge_prosody(
    voice_spec: str,
    *,
    pitch_delta_hz: int = 0,
    rate_delta_pct: int = 0,
    volume_delta_pct: int = 0,
) -> str:
    """Layer emotion/prosody deltas onto an Edge voice spec without losing character identity."""
    if pitch_delta_hz == 0 and rate_delta_pct == 0 and volume_delta_pct == 0:
        return voice_spec
    base, pitch, rate, volume = parse_edge_voice_spec_full(voice_spec)
    new_pitch = max(-30, min(30, _parse_signed_int(pitch, "Hz") + pitch_delta_hz))
    new_rate = max(-35, min(35, _parse_signed_int(rate, "%") + rate_delta_pct))
    new_vol = max(-45, min(25, _parse_signed_int(volume, "%") + volume_delta_pct))
    parts: list[str] = []
    if new_pitch != 0:
        parts.append(f"pitch={new_pitch:+d}Hz")
    if new_rate != 0:
        parts.append(f"rate={new_rate:+d}%")
    if new_vol != 0:
        parts.append(f"volume={new_vol:+d}%")
    return f"{base}|{','.join(parts)}" if parts else base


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

    async def _speak_chunk(self, *, text: str, voice_spec: str) -> tuple[bytes, list[dict[str, float | str]]]:
        base_voice, pitch, rate, volume = parse_edge_voice_spec_full(voice_spec)
        last_exc: Exception | None = None
        for attempt in range(self._max_retries + 1):
            try:
                comm = edge_tts.Communicate(
                    text=text,
                    voice=base_voice,
                    pitch=pitch,
                    rate=rate,
                    volume=volume,
                    boundary="WordBoundary",
                )
                buf = bytearray()
                words: list[dict[str, float | str]] = []
                async for item in comm.stream():
                    kind = item.get("type")
                    if kind == "audio":
                        data = item.get("data")
                        if isinstance(data, (bytes, bytearray)):
                            buf.extend(data)
                    elif kind == "WordBoundary":
                        offset_ticks = float(item.get("offset") or 0.0)
                        dur_ticks = float(item.get("duration") or 0.0)
                        word_text = str(item.get("text") or "").strip()
                        if word_text:
                            words.append(
                                {
                                    "word": word_text,
                                    "start_sec": round(offset_ticks / 10_000_000.0, 3),
                                    "duration_sec": round(dur_ticks / 10_000_000.0, 3),
                                }
                            )
                if not buf:
                    raise MediaGenerationError(f"Edge TTS returned empty audio for voice '{base_voice}'.")
                return bytes(buf), words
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

        async def _run(idx: int, voice_spec: str, chunk: str) -> tuple[int, bytes, str, list[dict[str, float | str]]]:
            async with sem:
                raw, words = await self._speak_chunk(text=chunk, voice_spec=voice_spec)
                return idx, raw, chunk, words

        completed = await asyncio.gather(*[_run(i, v, c) for i, v, c in tasks])
        completed.sort(key=lambda item: item[0])

        audio_parts: list[bytes] = []
        text_parts: list[str] = []
        all_words: list[dict[str, float | str]] = []
        running_offset = 0.0
        for idx, raw, chunk, words in completed:
            audio_parts.append(raw if idx == 0 else strip_id3v2_header(raw))
            text_parts.append(chunk)
            for wt in words:
                all_words.append(
                    {
                        "word": wt["word"],
                        "start_sec": round(running_offset + float(wt["start_sec"]), 3),
                        "duration_sec": float(wt["duration_sec"]),
                    }
                )
            if words:
                last_w = words[-1]
                running_offset += float(last_w["start_sec"]) + float(last_w["duration_sec"]) + 0.12
            else:
                running_offset += estimate_speech_duration_seconds(chunk, wpm=145.0)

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
            word_timings=all_words,
        )
