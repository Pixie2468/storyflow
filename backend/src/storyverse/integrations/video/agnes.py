"""Agnes AI video generation adapter (`agnes-video-2.5-flash`, 720P, 4–12s clips)."""

from __future__ import annotations

import logging
from typing import Any, Literal
from urllib.parse import urlsplit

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


def _derive_origin(base_url: str) -> str:
    parts = urlsplit(base_url.strip())
    if parts.scheme and parts.netloc:
        return f"{parts.scheme}://{parts.netloc}"
    return "https://apihub.agnes-ai.com"


def _normalize_status(raw: str) -> Literal["queued", "running", "completed", "failed"]:
    val = raw.strip().lower()
    if val in {"completed", "succeeded", "success", "done"}:
        return "completed"
    if val in {"failed", "error", "cancelled", "canceled"}:
        return "failed"
    if val in {"queued", "pending", "submitted", "created"}:
        return "queued"
    return "running"


def _clamp_agnes_seconds(duration_seconds: float) -> str:
    """Agnes Video 2.5 Flash requires `seconds` as a string from '4' to '12'."""
    clamped = max(4, min(12, round(duration_seconds)))
    return str(clamped)


def _normalize_aspect_ratio(aspect_ratio: str) -> str:
    ar = aspect_ratio.strip()
    if ar in {"16:9", "9:16", "1:1", "4:3", "3:4", "21:9"}:
        return ar
    return "16:9"


class AgnesVideoProvider(VideoProvider):
    """Calls Agnes AI's async OpenAI-Videos-compatible API (`agnes-video-2.5-flash`).

    Free promotion specs (verified Dec 2026):
    - 4–12s per clip at 720P (`size: "720P"` required by Flash)
    - ~1 req/min free-tier pacing (enforced at queue layer via `next_submit_at`)
    - Up to 5 reference images (public URLs) for consistent characters across shots
    - Works 100% on Vercel serverless (async submit/poll; handles 60+ min queue waits)
    """

    def __init__(self, app_settings: Settings = settings) -> None:
        self._api_key = app_settings.agnes_api_key.strip()
        self._base_url = (
            app_settings.agnes_base_url.strip().rstrip("/") or "https://apihub.agnes-ai.com/v1"
        )
        self._origin = _derive_origin(self._base_url)
        self._model = app_settings.agnes_video_model.strip() or "agnes-video-2.5-flash"
        self._timeout = app_settings.agnes_timeout_seconds
        self._last_completed_urls: dict[str, str] = {}

    @property
    def provider_name(self) -> str:
        return "agnes"

    @property
    def model_name(self) -> str:
        return self._model

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key)

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }

    def _ensure_configured(self) -> None:
        if not self._api_key:
            raise MediaConfigurationError(
                "AGNES_API_KEY is not configured. Create a free key at https://platform.agnes-ai.com "
                "and set AGNES_API_KEY in backend/.env (or Vercel Environment Variables)."
            )

    async def check_health(self) -> VideoWorkerHealth:
        if not self._api_key:
            return VideoWorkerHealth(
                configured=False,
                online=False,
                provider=self.provider_name,
                model=self._model,
                error="Set AGNES_API_KEY from https://platform.agnes-ai.com to enable Agnes 720p (12s clips, $0).",
            )
        return VideoWorkerHealth(
            configured=True,
            online=True,
            provider=self.provider_name,
            model=self._model,
            gpu_name="Agnes Cloud (720P · async queue)",
            queue_size=0,
        )

    async def submit_clip(self, request: VideoClipRequest) -> VideoJobSubmission:
        self._ensure_configured()
        ref_urls = [
            u.strip()
            for u in request.reference_image_urls
            if u.strip().startswith(("http://", "https://"))
        ][:5]
        # Avoid sending localhost URLs since Agnes cloud servers cannot fetch them.
        public_refs = [
            u
            for u in ref_urls
            if "localhost" not in u.lower() and "127.0.0.1" not in u
        ]

        payload: dict[str, Any] = {
            "model": self._model,
            "prompt": request.prompt.strip()[:1200],
            "seconds": _clamp_agnes_seconds(request.duration_seconds),
            "size": "720P",
            "aspect_ratio": _normalize_aspect_ratio(request.aspect_ratio),
            "n": 1,
        }
        if public_refs:
            payload["mode"] = "reference"
            payload["images"] = public_refs
        else:
            payload["mode"] = "text"
        if request.seed is not None:
            payload["seed"] = int(request.seed)

        url = f"{self._base_url}/videos"
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(url, headers=self._headers(), json=payload)
        except httpx.RequestError as exc:
            raise MediaGenerationError(
                f"Cannot reach Agnes AI video API: {exc}",
                details={"provider": self.provider_name, "retryable": True},
            ) from exc

        if resp.status_code == 429:
            retry_after = resp.headers.get("retry-after", "")
            raise MediaGenerationError(
                f"Agnes AI rate limit (HTTP 429): {resp.text[:250]}",
                details={
                    "provider": self.provider_name,
                    "status_code": 429,
                    "retryable": True,
                    "retry_after": retry_after,
                },
            )
        if resp.status_code >= 500:
            raise MediaGenerationError(
                f"Agnes AI server error (HTTP {resp.status_code}): {resp.text[:250]}",
                details={
                    "provider": self.provider_name,
                    "status_code": resp.status_code,
                    "retryable": True,
                },
            )
        if resp.status_code >= 400:
            raise MediaGenerationError(
                f"Agnes AI rejected request (HTTP {resp.status_code}): {resp.text[:350]}",
                details={
                    "provider": self.provider_name,
                    "status_code": resp.status_code,
                    "retryable": False,
                },
            )

        try:
            data = resp.json()
        except ValueError as exc:
            raise MediaGenerationError(
                "Agnes AI returned a non-JSON response."
            ) from exc

        video_id = str(
            data.get("video_id") or data.get("id") or data.get("task_id") or ""
        ).strip()
        if not video_id:
            raise MediaGenerationError(
                f"Agnes AI did not return a video_id: {str(data)[:250]}"
            )
        status = _normalize_status(str(data.get("status") or "queued"))
        return VideoJobSubmission(
            external_job_id=video_id,
            status=status,
            provider=self.provider_name,
            model=self._model,
        )

    async def get_status(self, external_job_id: str) -> VideoJobStatus:
        self._ensure_configured()
        primary_url = f"{self._origin}/agnesapi"
        fallback_url = f"{self._base_url}/videos/{external_job_id}"
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.get(
                    primary_url,
                    headers=self._headers(),
                    params={"video_id": external_job_id, "model_name": self._model},
                )
                if resp.status_code == 404:
                    resp = await client.get(fallback_url, headers=self._headers())
        except httpx.RequestError as exc:
            raise MediaGenerationError(
                f"Failed polling Agnes job {external_job_id}: {exc}",
                details={"provider": self.provider_name, "retryable": True},
            ) from exc

        if resp.status_code == 429 or resp.status_code >= 500:
            # Treat temporary poll throttling softly as still queued/running.
            return VideoJobStatus(
                external_job_id=external_job_id,
                status="running",
                progress_pct=15,
                model=self._model,
            )
        if resp.status_code >= 400:
            return VideoJobStatus(
                external_job_id=external_job_id,
                status="failed",
                error=f"Agnes poll HTTP {resp.status_code}: {resp.text[:250]}",
                model=self._model,
            )

        data = resp.json()
        status = _normalize_status(str(data.get("status") or "running"))
        output_url = str(data.get("url") or "").strip() or None
        if not output_url and isinstance(data.get("content"), dict):
            output_url = str(data["content"].get("video_url") or "").strip() or None
        if output_url:
            self._last_completed_urls[external_job_id] = output_url
        err_val = data.get("error")
        err_str = (
            str(err_val.get("message") if isinstance(err_val, dict) else err_val)[:300]
            if err_val
            else None
        )
        progress = int(data.get("progress") or (100 if status == "completed" else 25))
        return VideoJobStatus(
            external_job_id=external_job_id,
            status=status,
            progress_pct=progress,
            error=err_str,
            model=self._model,
            output_url=output_url,
        )

    async def download_clip(self, external_job_id: str, *, output_url: str | None = None) -> bytes:
        target_url = (output_url or self._last_completed_urls.get(external_job_id) or "").strip()
        if not target_url:
            st = await self.get_status(external_job_id)
            target_url = (st.output_url or "").strip()
        if not target_url:
            raise MediaGenerationError(
                f"Agnes job {external_job_id} completed without a downloadable video URL."
            )
        try:
            async with httpx.AsyncClient(timeout=120.0, follow_redirects=True) as client:
                resp = await client.get(target_url)
        except httpx.RequestError as exc:
            raise MediaGenerationError(
                f"Failed downloading Agnes MP4 for {external_job_id}: {exc}"
            ) from exc
        if resp.status_code >= 400 or not resp.content:
            raise MediaGenerationError(
                f"Agnes MP4 download failed (HTTP {resp.status_code})."
            )
        return resp.content