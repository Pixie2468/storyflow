"""Image provider exports and factory."""

from __future__ import annotations

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.image.agnes import AgnesImageProvider
from storyverse.integrations.image.base import (
    ImageGenerationRequest,
    ImageGenerationResult,
    ImageProvider,
    detect_image_format,
)
from storyverse.integrations.image.cloudflare import CloudflareImageProvider
from storyverse.integrations.image.gemini import GeminiImageProvider


def get_image_provider(app_settings: Settings = settings) -> ImageProvider:
    """FastAPI dependency returning the configured image generation provider."""
    provider = app_settings.image_provider.strip().lower() or "auto"
    if provider == "agnes":
        return AgnesImageProvider(app_settings)
    if provider == "cloudflare":
        return CloudflareImageProvider(app_settings)
    if provider in {"gemini", "google", "imagen"}:
        return GeminiImageProvider(app_settings)
    if provider == "auto":
        if app_settings.agnes_api_key.strip():
            return AgnesImageProvider(app_settings)
        return CloudflareImageProvider(app_settings)
    raise MediaConfigurationError(
        f"Unsupported IMAGE_PROVIDER='{provider}'. Expected 'auto', 'agnes', 'cloudflare', or 'gemini'."
    )


__all__ = [
    "AgnesImageProvider",
    "CloudflareImageProvider",
    "GeminiImageProvider",
    "ImageGenerationRequest",
    "ImageGenerationResult",
    "ImageProvider",
    "detect_image_format",
    "get_image_provider",
]