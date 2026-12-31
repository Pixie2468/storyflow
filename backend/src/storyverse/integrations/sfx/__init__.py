"""SFX provider exports and factory."""

from __future__ import annotations

from storyverse.config import Settings, settings
from storyverse.integrations.sfx.base import (
    AMBIENCE_TYPES,
    SAMPLE_RATE,
    SFX_TYPES,
    AmbienceRequest,
    SFXProvider,
    SFXRequest,
)
from storyverse.integrations.sfx.elevenlabs import ElevenLabsSFXProvider
from storyverse.integrations.sfx.gemini import GeminiSFXProvider
from storyverse.integrations.sfx.mixer import (
    MixTrackItem,
    decode_audio_bytes_to_pcm,
    encode_pcm_to_mp3,
    is_ffmpeg_available,
    mix_scene_timeline,
    mix_scene_timeline_with_offsets,
    normalize_speech_rms,
    trim_silence,
    trim_silence_with_offset,
)
from storyverse.integrations.sfx.procedural import ProceduralSFXProvider


def get_sfx_provider(app_settings: Settings = settings) -> SFXProvider:
    """Return the configured SFX & ambience provider (procedural works zero-config)."""
    provider = app_settings.sfx_provider.strip().lower() or "procedural"
    if provider == "elevenlabs":
        return ElevenLabsSFXProvider(app_settings)
    if provider in {"gemini", "google"}:
        return GeminiSFXProvider()
    return ProceduralSFXProvider()


__all__ = [
    "AMBIENCE_TYPES",
    "AmbienceRequest",
    "ElevenLabsSFXProvider",
    "GeminiSFXProvider",
    "MixTrackItem",
    "ProceduralSFXProvider",
    "SAMPLE_RATE",
    "SFXProvider",
    "SFXRequest",
    "SFX_TYPES",
    "decode_audio_bytes_to_pcm",
    "encode_pcm_to_mp3",
    "get_sfx_provider",
    "is_ffmpeg_available",
    "mix_scene_timeline",
    "mix_scene_timeline_with_offsets",
    "normalize_speech_rms",
    "trim_silence",
    "trim_silence_with_offset",
]
