"""Provider-agnostic image generation interface and DTOs."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class ImageGenerationRequest:
    """Normalized request sent to any image provider."""

    prompt: str
    width: int = 1024
    height: int = 1024
    aspect_ratio: str = "1:1"
    negative_prompt: str | None = None
    steps: int | None = None
    seed: int | None = None


@dataclass(frozen=True, slots=True)
class ImageGenerationResult:
    """Normalized image output returned by any image provider."""

    data: bytes
    content_type: str
    extension: str
    provider: str
    model: str


def detect_image_format(data: bytes, fallback_content_type: str = "image/jpeg") -> tuple[str, str]:
    """Detect (content_type, file_extension) from magic bytes."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", "jpg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp", "webp"

    lower_ct = fallback_content_type.split(";", 1)[0].strip().lower()
    if lower_ct == "image/png":
        return "image/png", "png"
    if lower_ct == "image/webp":
        return "image/webp", "webp"
    return "image/jpeg", "jpg"


class ImageProvider(ABC):
    """Abstract interface allowing image providers to be swapped via configuration."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Human-readable provider identifier stored in job logs."""

    @property
    @abstractmethod
    def model_name(self) -> str:
        """Configured model identifier."""

    @abstractmethod
    async def generate_image(
        self,
        request: ImageGenerationRequest,
    ) -> ImageGenerationResult:
        """Generate a single image from a prompt."""
