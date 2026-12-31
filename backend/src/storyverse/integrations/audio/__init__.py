"""Audio / TTS provider exports and factory."""

from __future__ import annotations

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.audio.base import (
    AudioProvider,
    AudioSynthesisRequest,
    AudioSynthesisResult,
    SpeechSegment,
    VoiceOption,
    estimate_speech_duration_seconds,
    merge_adjacent_segments,
    split_text_into_chunks,
    strip_id3v2_header,
)
from storyverse.integrations.audio.deepgram import (
    CHARACTER_VOICE_POOL,
    DEEPGRAM_VOICES,
    DeepgramAudioProvider,
)
from storyverse.integrations.audio.edge import (
    EDGE_VOICES,
    EdgeAudioProvider,
    get_edge_voice_pools,
    infer_edge_voice_gender,
    normalize_language_code,
)
from storyverse.integrations.audio.gemini import GeminiAudioProvider
from storyverse.integrations.audio.sarvam import (
    SARVAM_VOICES,
    SarvamAudioProvider,
    get_sarvam_voice_pools,
    infer_sarvam_voice_gender,
    is_sarvam_voice,
)


def get_audio_provider(app_settings: Settings = settings) -> AudioProvider:
    """FastAPI dependency returning the configured audio/TTS provider."""
    provider = app_settings.audio_provider.strip().lower() or "edge"
    if provider == "sarvam":
        return SarvamAudioProvider(app_settings)
    if provider in {"edge", "auto", "indian"}:
        return EdgeAudioProvider(app_settings)
    if provider == "deepgram":
        return DeepgramAudioProvider(app_settings)
    if provider in {"gemini", "google"}:
        return GeminiAudioProvider(app_settings)
    raise MediaConfigurationError(
        f"Unsupported AUDIO_PROVIDER='{provider}'. Expected 'sarvam', 'edge', 'deepgram', or 'gemini'."
    )


__all__ = [
    "AudioProvider",
    "AudioSynthesisRequest",
    "AudioSynthesisResult",
    "CHARACTER_VOICE_POOL",
    "DEEPGRAM_VOICES",
    "DeepgramAudioProvider",
    "EDGE_VOICES",
    "EdgeAudioProvider",
    "GeminiAudioProvider",
    "SARVAM_VOICES",
    "SarvamAudioProvider",
    "SpeechSegment",
    "VoiceOption",
    "estimate_speech_duration_seconds",
    "get_audio_provider",
    "get_edge_voice_pools",
    "get_sarvam_voice_pools",
    "infer_edge_voice_gender",
    "infer_sarvam_voice_gender",
    "is_sarvam_voice",
    "merge_adjacent_segments",
    "normalize_language_code",
    "split_text_into_chunks",
    "strip_id3v2_header",
]
