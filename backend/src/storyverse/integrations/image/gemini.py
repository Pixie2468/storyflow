"""Google AI Studio (Imagen / Gemini) image provider placeholder for future billing switch."""

from __future__ import annotations

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.image.base import (
    ImageGenerationRequest,
    ImageGenerationResult,
    ImageProvider,
)


class GeminiImageProvider(ImageProvider):
    """Drop-in slot for Google AI Studio image generation once billing is enabled.

    Set IMAGE_PROVIDER=gemini, AI_PROVIDER_API_KEY, and GEMINI_IMAGE_MODEL
    (e.g. imagen-3.0-generate-002 or gemini-2.5-flash-image) to activate.
    """

    def __init__(self, app_settings: Settings = settings) -> None:
        self._model = app_settings.gemini_image_model.strip() or "imagen-3.0-generate-002"
        self._api_key = app_settings.ai_provider_api_key.strip()

    @property
    def provider_name(self) -> str:
        return "gemini"

    @property
    def model_name(self) -> str:
        return self._model

    async def generate_image(
        self,
        request: ImageGenerationRequest,
    ) -> ImageGenerationResult:
        _ = request
        raise MediaConfigurationError(
            "Google AI Studio image generation is not yet enabled. "
            "Keep IMAGE_PROVIDER=cloudflare for now, or enable billing on Google AI Studio "
            "and wire the Imagen/Gemini call in integrations/image/gemini.py."
        )
