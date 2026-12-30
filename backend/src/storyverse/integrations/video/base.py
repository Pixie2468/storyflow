"""Provider-agnostic async video clip generation interface."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Literal

VideoStatusLiteral = Literal["queued", "running", "completed", "failed"]


@dataclass(frozen=True, slots=True)
class VideoClipRequest:
    """Normalized request for generating one short AI video clip (~3–12s)."""

    prompt: str
    width: int = 704
    height: int = 480
    duration_seconds: float = 5.0
    fps: int = 24
    aspect_ratio: str = "16:9"
    negative_prompt: str = (
        "anime, manga, big shiny eyes, 3d render, cgi, photorealistic, realistic skin, glossy shading, "
        "cluttered background, cropped character, cut-off person, logos, signage, painted letters, "
        "worst quality, blurry, jittery, distorted, static image, watermark, "
        "text, letters, subtitles, speech bubbles, logo"
    )
    image_bytes: bytes | None = None  # Optional reference frame for Image-to-Video (I2V)
    reference_image_urls: tuple[str, ...] = ()  # Up to 5 character/style ref URLs (Agnes)
    seed: int | None = None


@dataclass(frozen=True, slots=True)
class VideoJobSubmission:
    """Returned immediately when an async video clip job is queued."""

    external_job_id: str
    status: VideoStatusLiteral
    provider: str
    model: str


@dataclass(frozen=True, slots=True)
class VideoJobStatus:
    """Current polling state of an async video clip job."""

    external_job_id: str
    status: VideoStatusLiteral
    progress_pct: int = 0
    error: str | None = None
    model: str | None = None
    output_url: str | None = None


@dataclass(frozen=True, slots=True)
class VideoWorkerHealth:
    """Live health status of the configured video worker."""

    configured: bool
    online: bool
    provider: str
    model: str
    gpu_name: str | None = None
    queue_size: int = 0
    error: str | None = None


class VideoProvider(ABC):
    """Abstract async interface for Free (Colab/Kaggle GPU) and Paid (Gemini Veo) video."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Human-readable provider identifier."""

    @property
    @abstractmethod
    def model_name(self) -> str:
        """Configured video model identifier."""

    @abstractmethod
    async def check_health(self) -> VideoWorkerHealth:
        """Check whether the video backend/worker is reachable and ready."""

    @abstractmethod
    async def submit_clip(self, request: VideoClipRequest) -> VideoJobSubmission:
        """Submit one short clip job asynchronously and return its external job ID."""

    @abstractmethod
    async def get_status(self, external_job_id: str) -> VideoJobStatus:
        """Poll current status for a previously submitted clip job."""

    @abstractmethod
    async def download_clip(self, external_job_id: str) -> bytes:
        """Download completed MP4 clip bytes for a job."""
