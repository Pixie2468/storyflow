"""Google AI Studio (Gemini TTS) audio provider placeholder for future billing switch."""

from __future__ import annotations

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.audio.base import (
    AudioProvider,
    AudioSynthesisRequest,
    AudioSynthesisResult,
    VoiceOption,
)

GEMINI_VOICES: tuple[VoiceOption, ...] = (
    VoiceOption("Kore", "Kore", "female", "Firm & clear (Gemini TTS)", "gemini"),
    VoiceOption("Puck", "Puck", "male", "Upbeat & lively (Gemini TTS)", "gemini"),
    VoiceOption("Charon", "Charon", "male", "Informative & steady (Gemini TTS)", "gemini"),
    VoiceOption("Aoede", "Aoede", "female", "Breezy & expressive (Gemini TTS)", "gemini"),
)


class GeminiAudioProvider(AudioProvider):
    """Drop-in slot for Google AI Studio TTS once billing is enabled.

    Set AUDIO_PROVIDER=gemini, AI_PROVIDER_API_KEY, and GEMINI_AUDIO_MODEL
    (e.g. gemini-2.5-flash-preview-tts) to activate.
    """

    def __init__(self, app_settings: Settings = settings) -> None:
        self._model = app_settings.gemini_audio_model.strip() or "gemini-2.5-flash-preview-tts"
        self._api_key = app_settings.ai_provider_api_key.strip()

    @property
    def provider_name(self) -> str:
        return "gemini"

    @property
    def default_voice(self) -> str:
        return "Kore"

    def list_voices(self) -> list[VoiceOption]:
        return list(GEMINI_VOICES)

    async def synthesize(
        self,
        request: AudioSynthesisRequest,
    ) -> AudioSynthesisResult:
        _ = request
        raise MediaConfigurationError(
            "Google AI Studio TTS is not yet enabled. "
            "Keep AUDIO_PROVIDER=deepgram for now, or enable billing on Google AI Studio "
            "and wire the Gemini TTS call in integrations/audio/gemini.py."
        )
