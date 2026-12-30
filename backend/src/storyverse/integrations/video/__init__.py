"""Video provider exports and factory."""

from __future__ import annotations

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.video.agnes import AgnesVideoProvider
from storyverse.integrations.video.base import (
    VideoClipRequest,
    VideoJobStatus,
    VideoJobSubmission,
    VideoProvider,
    VideoWorkerHealth,
)
from storyverse.integrations.video.gemini import GeminiVideoProvider
from storyverse.integrations.video.kaggle_runner import (
    get_kaggle_kernel_status,
    is_kaggle_auto_start_configured,
    trigger_kaggle_kernel,
)
from storyverse.integrations.video.selfhost_gpu import SelfHostGPUVideoProvider
from storyverse.integrations.video.zsky import ZSkyVideoProvider


def get_video_provider(app_settings: Settings = settings) -> VideoProvider:
    """Select active video provider.

    - `agnes`: Agnes AI free promo (`agnes-video-2.5-flash`, 720p, 4-12s clips, works on Vercel)
    - `zsky`: ZSky AI (5s 720p + synced audio, via official MCP OAuth token OR REST API key)
    - `selfhost_gpu`: Kaggle/Colab Wan2.1-1.3B worker (local ngrok URL OR headless outbound poll)
    - `gemini`: Google AI Studio Veo (paid Creator Studio later)
    - `auto`: prefers Agnes when `AGNES_API_KEY` is set, else ZSky, else selfhost_gpu, else Gemini
    """
    provider = app_settings.video_provider.strip().lower() or "auto"
    if provider == "agnes":
        return AgnesVideoProvider(app_settings)
    if provider == "zsky":
        return ZSkyVideoProvider(app_settings)
    if provider in {"selfhost_gpu", "colab", "kaggle", "local_gpu"}:
        # In production without headless Kaggle config, block local ngrok tunnels.
        if app_settings.is_production and not is_kaggle_auto_start_configured(app_settings):
            return GeminiVideoProvider(app_settings)
        return SelfHostGPUVideoProvider(app_settings)
    if provider in {"gemini", "veo", "google"}:
        return GeminiVideoProvider(app_settings)
    if provider in {"auto", "flux_motion"}:
        if app_settings.agnes_api_key.strip():
            return AgnesVideoProvider(app_settings)
        if app_settings.zsky_api_key.strip() or app_settings.zsky_mcp_token.strip():
            return ZSkyVideoProvider(app_settings)
        if not app_settings.is_production or is_kaggle_auto_start_configured(app_settings):
            return SelfHostGPUVideoProvider(app_settings)
        return GeminiVideoProvider(app_settings)
    raise MediaConfigurationError(
        f"Unsupported VIDEO_PROVIDER='{provider}'. Expected 'auto', 'agnes', 'zsky', 'selfhost_gpu', 'flux_motion', or 'gemini'."
    )


__all__ = [
    "AgnesVideoProvider",
    "GeminiVideoProvider",
    "SelfHostGPUVideoProvider",
    "VideoClipRequest",
    "VideoJobStatus",
    "VideoJobSubmission",
    "VideoProvider",
    "VideoWorkerHealth",
    "ZSkyVideoProvider",
    "get_kaggle_kernel_status",
    "get_video_provider",
    "is_kaggle_auto_start_configured",
    "trigger_kaggle_kernel",
]