"""ElevenLabs Sound Effects adapter (ready to swap in via SFX_PROVIDER=elevenlabs)."""

from __future__ import annotations

import logging

import httpx

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.sfx.base import AmbienceRequest, SFXProvider, SFXRequest
from storyverse.integrations.sfx.mixer import decode_audio_bytes_to_pcm
from storyverse.integrations.sfx.procedural import ProceduralSFXProvider

logger = logging.getLogger(__name__)

_ELEVENLABS_SFX_URL = "https://api.elevenlabs.io/v1/sound-generation"


class ElevenLabsSFXProvider(SFXProvider):
    """Generates realistic AI Foley/SFX using ElevenLabs Sound Effects API.

    Set SFX_PROVIDER=elevenlabs and ELEVENLABS_API_KEY in `.env` / Vercel to enable.
    Falls back cleanly to procedural ambience/SFX if a request fails.
    """

    def __init__(self, app_settings: Settings = settings) -> None:
        self._api_key = app_settings.elevenlabs_api_key.strip()
        self._fallback = ProceduralSFXProvider()

    @property
    def provider_name(self) -> str:
        return "elevenlabs"

    async def _call_api(self, text: str, duration_seconds: float) -> list[float]:
        if not self._api_key:
            raise MediaConfigurationError(
                "ElevenLabs SFX is not configured. Set ELEVENLABS_API_KEY or use SFX_PROVIDER=procedural."
            )
        clamped_dur = max(0.5, min(22.0, duration_seconds))
        async with httpx.AsyncClient(timeout=45.0) as client:
            response = await client.post(
                _ELEVENLABS_SFX_URL,
                headers={
                    "xi-api-key": self._api_key,
                    "Content-Type": "application/json",
                },
                json={
                    "text": text,
                    "duration_seconds": clamped_dur,
                    "prompt_influence": 0.45,
                },
            )
        response.raise_for_status()
        return await decode_audio_bytes_to_pcm(response.content)

    async def generate_sfx_pcm(self, request: SFXRequest) -> list[float]:
        try:
            return await self._call_api(request.prompt, request.duration_seconds)
        except MediaConfigurationError:
            raise
        except Exception as exc:
            logger.warning("ElevenLabs SFX failed (%s); falling back to procedural.", exc)
            return await self._fallback.generate_sfx_pcm(request)

    async def generate_ambience_pcm(self, request: AmbienceRequest) -> list[float]:
        if request.ambience_type == "quiet":
            return await self._fallback.generate_ambience_pcm(request)
        try:
            loop = await self._call_api(
                f"subtle continuous ambient background sound of {request.ambience_type}, no music, no voices",
                min(12.0, request.duration_seconds),
            )
            if not loop:
                return await self._fallback.generate_ambience_pcm(request)
            target_len = int(24_000 * request.duration_seconds)
            if len(loop) >= target_len:
                return loop[:target_len]
            # Tile smoothly to cover the full scene duration
            repeats = (target_len // len(loop)) + 1
            return (loop * repeats)[:target_len]
        except MediaConfigurationError:
            raise
        except Exception as exc:
            logger.warning("ElevenLabs ambience failed (%s); falling back to procedural.", exc)
            return await self._fallback.generate_ambience_pcm(request)
