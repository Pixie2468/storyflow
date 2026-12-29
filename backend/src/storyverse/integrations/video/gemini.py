"""Google AI Studio (Veo) paid video provider placeholder for Creator Studio plan."""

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


class GeminiVideoProvider(VideoProvider):
    """Drop-in slot for Google AI Studio Veo once paid billing is enabled."""

    def __init__(self, app_settings: Settings = settings) -> None:
        self._model = app_settings.gemini_video_model.strip() or "veo-2.0-generate-001"
        self._api_key = app_settings.ai_provider_api_key.strip()

    @property
    def provider_name(self) -> str:
        return "gemini"

    @property
    def model_name(self) -> str:
        return self._model

    async def check_health(self) -> VideoWorkerHealth:
        return VideoWorkerHealth(
            configured=bool(self._api_key),
            online=False,
            provider=self.provider_name,
            model=self._model,
            error="Creator Studio (Google AI Studio Veo) will be enabled once billing is turned on.",
        )

    async def submit_clip(self, request: VideoClipRequest) -> VideoJobSubmission:
        _ = request
        raise MediaConfigurationError(
            "Google AI Studio Veo is reserved for the paid Creator Studio plan. "
            "Use VIDEO_PROVIDER=selfhost_gpu with your Kaggle/Colab notebook on the Free Plan."
        )

    async def get_status(self, external_job_id: str) -> VideoJobStatus:
        _ = external_job_id
        raise MediaConfigurationError("Google AI Studio Veo is not enabled yet.")

    async def download_clip(self, external_job_id: str) -> bytes:
        _ = external_job_id
        raise MediaConfigurationError("Google AI Studio Veo is not enabled yet.")
