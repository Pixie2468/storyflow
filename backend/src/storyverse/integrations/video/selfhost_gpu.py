"""Self-hosted Kaggle / Google Colab GPU video worker adapter (LTX-Video / Wan2.1-1.3B)."""

from __future__ import annotations

import logging
from typing import Any, Literal

import httpx

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError, MediaGenerationError
from storyverse.integrations.video.base import (
    VideoClipRequest,
    VideoJobStatus,
    VideoJobSubmission,
    VideoProvider,
    VideoWorkerHealth,
)

logger = logging.getLogger(__name__)


def _clean_worker_error(status_code: int, body: str) -> str:
    """Turn verbose ngrok HTML error pages into crisp actionable messages."""
    text = body or ""
    if "ERR_NGROK_3200" in text or "is offline" in text.lower():
        return "GPU worker tunnel is offline (ERR_NGROK_3200). Start the Kaggle/Colab notebook or enable headless Kaggle auto-start."
    if "<html" in text.lower() or "<!doctype" in text.lower():
        return f"GPU worker returned HTML error (HTTP {status_code}). Check that the notebook is still running."
    return f"HTTP {status_code}: {text[:250]}"


class SelfHostGPUVideoProvider(VideoProvider):
    """Calls the FastAPI worker running inside a Kaggle or Colab notebook via ngrok/tunnel."""

    def __init__(self, app_settings: Settings = settings) -> None:
        self._base_url = app_settings.gpu_worker_url.strip().rstrip("/")
        self._secret = app_settings.gpu_worker_secret.strip()
        self._model = app_settings.gpu_worker_model.strip() or "wan-1.3b-causvid"
        self._timeout = app_settings.gpu_worker_timeout_seconds

    @property
    def provider_name(self) -> str:
        return "selfhost_gpu"

    @property
    def model_name(self) -> str:
        return self._model

    def _headers(self) -> dict[str, str]:
        headers = {
            # Bypass ngrok's free-tier HTML warning page for API requests.
            "ngrok-skip-browser-warning": "true",
        }
        if self._secret:
            headers["Authorization"] = f"Bearer {self._secret}"
        return headers

    def _ensure_configured(self) -> str:
        if not self._base_url:
            raise MediaConfigurationError(
                "GPU worker URL is not configured. Run notebooks/storyverse_gpu_worker.ipynb "
                "on Kaggle or Google Colab and set GPU_WORKER_URL (and GPU_WORKER_SECRET) in backend/.env."
            )
        return self._base_url

    async def check_health(self) -> VideoWorkerHealth:
        if not self._base_url:
            return VideoWorkerHealth(
                configured=False,
                online=False,
                provider=self.provider_name,
                model=self._model,
                error="Set GPU_WORKER_URL in backend/.env after starting the Kaggle/Colab notebook.",
            )
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(f"{self._base_url}/health", headers=self._headers())
            if resp.status_code >= 400:
                return VideoWorkerHealth(
                    configured=True,
                    online=False,
                    provider=self.provider_name,
                    model=self._model,
                    error=_clean_worker_error(resp.status_code, resp.text),
                )
            data = resp.json()
            return VideoWorkerHealth(
                configured=True,
                online=True,
                provider=self.provider_name,
                model=str(data.get("model") or self._model),
                gpu_name=str(data.get("gpu") or "") or None,
                queue_size=int(data.get("queue_size") or 0),
            )
        except Exception as exc:
            return VideoWorkerHealth(
                configured=True,
                online=False,
                provider=self.provider_name,
                model=self._model,
                error=f"Unreachable: {exc}",
            )

    async def submit_clip(self, request: VideoClipRequest) -> VideoJobSubmission:
        base_url = self._ensure_configured()
        form_data: dict[str, Any] = {
            "prompt": request.prompt.strip(),
            "negative_prompt": request.negative_prompt,
            "width": str(request.width),
            "height": str(request.height),
            "duration_seconds": str(round(max(2.0, min(6.0, request.duration_seconds)), 2)),
            "fps": str(request.fps),
        }
        if request.seed is not None:
            form_data["seed"] = str(request.seed)
        files = (
            {"image": ("keyframe.jpg", request.image_bytes, "image/jpeg")}
            if request.image_bytes is not None
            else None
        )
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(
                    f"{base_url}/generate",
                    headers=self._headers(),
                    data=form_data,
                    files=files,
                )
        except httpx.RequestError as exc:
            raise MediaGenerationError(
                f"Cannot reach GPU video worker at {base_url}: {exc}",
                details={"provider": self.provider_name},
            ) from exc

        if resp.status_code >= 400:
            raise MediaGenerationError(
                f"GPU worker rejected job ({_clean_worker_error(resp.status_code, resp.text)})",
                details={"provider": self.provider_name},
            )

        data = resp.json()
        job_id = str(data.get("job_id") or "").strip()
        if not job_id:
            raise MediaGenerationError("GPU worker did not return a job_id.")
        raw_status = str(data.get("status") or "queued").lower()
        status: Literal["queued", "running", "completed", "failed"] = (
            raw_status if raw_status in {"queued", "running", "completed", "failed"} else "queued"  # type: ignore[assignment]
        )
        return VideoJobSubmission(
            external_job_id=job_id,
            status=status,
            provider=self.provider_name,
            model=str(data.get("model") or self._model),
        )

    async def get_status(self, external_job_id: str) -> VideoJobStatus:
        base_url = self._ensure_configured()
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.get(
                    f"{base_url}/jobs/{external_job_id}",
                    headers=self._headers(),
                )
        except httpx.RequestError as exc:
            raise MediaGenerationError(f"Failed polling GPU job {external_job_id}: {exc}") from exc

        if resp.status_code >= 400:
            return VideoJobStatus(
                external_job_id=external_job_id,
                status="failed",
                error=_clean_worker_error(resp.status_code, resp.text),
            )
        data = resp.json()
        raw_status = str(data.get("status") or "running").lower()
        status: Literal["queued", "running", "completed", "failed"] = (
            raw_status if raw_status in {"queued", "running", "completed", "failed"} else "running"  # type: ignore[assignment]
        )
        return VideoJobStatus(
            external_job_id=external_job_id,
            status=status,
            progress_pct=int(data.get("progress_pct") or (100 if status == "completed" else 20)),
            error=str(data["error"]) if data.get("error") else None,
            model=str(data.get("model") or self._model),
        )

    async def download_clip(self, external_job_id: str) -> bytes:
        base_url = self._ensure_configured()
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                resp = await client.get(
                    f"{base_url}/jobs/{external_job_id}/video.mp4",
                    headers=self._headers(),
                )
        except httpx.RequestError as exc:
            raise MediaGenerationError(f"Failed downloading video {external_job_id}: {exc}") from exc

        if resp.status_code >= 400:
            raise MediaGenerationError(
                f"GPU worker video download failed ({_clean_worker_error(resp.status_code, resp.text)})"
            )
        if not resp.content:
            raise MediaGenerationError(f"GPU worker returned empty MP4 for job {external_job_id}.")
        return resp.content
