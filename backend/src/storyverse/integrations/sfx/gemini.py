"""Google AI Studio audio/SFX placeholder for future billing switch."""

from __future__ import annotations

from storyverse.integrations.sfx.base import AmbienceRequest, SFXProvider, SFXRequest
from storyverse.integrations.sfx.procedural import ProceduralSFXProvider


class GeminiSFXProvider(SFXProvider):
    """Uses built-in procedural SFX until Google AI Studio SFX/Lyria is wired."""

    def __init__(self) -> None:
        self._fallback = ProceduralSFXProvider()

    @property
    def provider_name(self) -> str:
        return "gemini"

    async def generate_sfx_pcm(self, request: SFXRequest) -> list[float]:
        return await self._fallback.generate_sfx_pcm(request)

    async def generate_ambience_pcm(self, request: AmbienceRequest) -> list[float]:
        return await self._fallback.generate_ambience_pcm(request)
