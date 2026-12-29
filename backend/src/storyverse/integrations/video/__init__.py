"""Video provider exports and factory."""

from __future__ import annotations

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.video.base import (
    VideoClipRequest,
    VideoJobStatus,
    VideoJobSubmission,
    VideoProvider,
    VideoWorkerHealth,
)
from storyverse.integrations.video.gemini import GeminiVideoProvider
from storyverse.integrations.video.selfhost_gpu import SelfHostGPUVideoProvider


def get_video_provider(app_settings: Settings = settings) -> VideoProvider:
    """Select video provider with a strict production guard against local Colab/Kaggle tunnels."""
    provider = app_settings.video_provider.strip().lower() or (
        "gemini" if app_settings.is_production else "selfhost_gpu"
    )
    if provider in {"selfhost_gpu", "colab", "kaggle", "local_gpu"}:
        # Never run or call ephemeral ngrok/Colab/Kaggle tunnels on Vercel / production.
        if app_settings.is_production:
            return GeminiVideoProvider(app_settings)
        return SelfHostGPUVideoProvider(app_settings)
    if provider in {"gemini", "veo", "google"}:
        return GeminiVideoProvider(app_settings)
    raise MediaConfigurationError(
        f"Unsupported VIDEO_PROVIDER='{provider}'. Expected 'selfhost_gpu' or 'gemini'."
    )


__all__ = [
    "GeminiVideoProvider",
    "SelfHostGPUVideoProvider",
    "VideoClipRequest",
    "VideoJobStatus",
    "VideoJobSubmission",
    "VideoProvider",
    "VideoWorkerHealth",
    "get_video_provider",
]
