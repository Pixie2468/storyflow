"""Agnes AI Image 2.5 Flash adapter (free tier, multi-image reference composition)."""

from __future__ import annotations

import asyncio
import base64
import logging
from typing import Any

import httpx

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError, MediaGenerationError
from storyverse.integrations.image.base import (
    ImageGenerationRequest,
    ImageGenerationResult,
    ImageProvider,
    detect_image_format,
)

logger = logging.getLogger(__name__)

_VALID_RATIOS = {"1:1", "3:4", "4:3", "16:9", "9:16", "2:3", "3:2", "21:9"}


def _pick_ratio(aspect_ratio: str, width: int, height: int) -> str:
    ar = aspect_ratio.strip()
    if ar in _VALID_RATIOS:
        return ar
    if width <= 0 or height <= 0:
        return "1:1"
    r = width / height
    if r >= 2.0:
        return "21:9"
    if r >= 1.55:
        return "16:9"
    if r >= 1.2:
        return "4:3"
    if r <= 0.65:
        return "9:16"
    if r <= 0.85:
        return "3:4"
    return "1:1"


def bytes_to_data_uri(raw_bytes: bytes) -> str:
    """Convert raw image bytes into a data URI accepted by Agnes `extra_body.image`."""
    ct, _ = detect_image_format(raw_bytes, "image/png")
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    return f"data:{ct};base64,{b64}"


class AgnesImageProvider(ImageProvider):
    """Calls Agnes AI `agnes-image-2.5-flash` (`POST /v1/images/generations`).

    Why this is preferred over 4-step Cloudflare FLUX models:
    - Crisp, distortion-free 2D stick-figure / vector comic / storybook art
    - Free on `AGNES_API_KEY` (1K–4K tiers + multi-image reference composition)
    - Doesn't hit Cloudflare's 10,000-neuron daily free cap
    """

    def __init__(self, app_settings: Settings = settings) -> None:
        self._api_key = app_settings.agnes_api_key.strip()
        self._base_url = (
            app_settings.agnes_base_url.strip().rstrip("/") or "https://apihub.agnes-ai.com/v1"
        )
        self._model = app_settings.agnes_image_model.strip() or "agnes-image-2.5-flash"
        self._timeout = max(60.0, app_settings.image_timeout_seconds)
        self._max_retries = app_settings.ai_max_retries

    @property
    def provider_name(self) -> str:
        return "agnes"

    @property
    def model_name(self) -> str:
        return self._model

    def _ensure_configured(self) -> str:
        if not self._api_key:
            raise MediaConfigurationError(
                "AGNES_API_KEY is not configured. Get a free key at https://platform.agnes-ai.com."
            )
        return self._api_key

    async def generate_image(
        self,
        request: ImageGenerationRequest,
    ) -> ImageGenerationResult:
        return await self.generate_with_references(
            prompt=request.prompt,
            aspect_ratio=request.aspect_ratio,
            width=request.width,
            height=request.height,
            reference_images=(),
        )

    async def generate_with_references(
        self,
        *,
        prompt: str,
        aspect_ratio: str = "4:3",
        width: int = 1024,
        height: int = 768,
        reference_images: tuple[str, ...] | list[str] = (),
        size: str = "1K",
    ) -> ImageGenerationResult:
        """Generate an image with optional multi-image character references (URLs or data URIs)."""
        api_key = self._ensure_configured()
        ratio = _pick_ratio(aspect_ratio, width, height)
        refs = [r.strip() for r in reference_images if r and r.strip()][:5]

        payload: dict[str, Any] = {
            "model": self._model,
            "prompt": prompt.strip(),
            "size": size,
            "ratio": ratio,
        }
        if refs:
            payload["extra_body"] = {
                "image": refs,
                "response_format": "b64_json",
            }
        else:
            payload["return_base64"] = True

        url = f"{self._base_url}/images/generations"
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        max_attempts = max(1, self._max_retries + 1)
        last_error = ""

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            for attempt in range(max_attempts):
                try:
                    resp = await client.post(url, headers=headers, json=payload)
                except httpx.RequestError as exc:
                    last_error = f"Agnes image request failed: {exc}"
                    if attempt + 1 < max_attempts:
                        await asyncio.sleep(2.0 * (attempt + 1))
                        continue
                    raise MediaGenerationError(
                        last_error,
                        details={"provider": self.provider_name, "model": self._model},
                    ) from exc

                if resp.status_code in {429, 500, 502, 503, 504} and attempt + 1 < max_attempts:
                    wait_sec = 2.5 * (attempt + 1)
                    logger.warning(
                        "Transient Agnes image failure (%s) on attempt %d/%d; retrying in %.1fs",
                        resp.status_code,
                        attempt + 1,
                        max_attempts,
                        wait_sec,
                    )
                    await asyncio.sleep(wait_sec)
                    continue

                if resp.status_code >= 400:
                    raise MediaGenerationError(
                        f"Agnes Image API returned HTTP {resp.status_code}: {resp.text[:400]}",
                        details={"provider": self.provider_name, "model": self._model},
                    )

                try:
                    body = resp.json()
                except ValueError as exc:
                    raise MediaGenerationError(
                        "Agnes Image API returned a non-JSON response."
                    ) from exc

                items = body.get("data") or []
                first = items[0] if isinstance(items, list) and items else {}
                b64_data = first.get("b64_json") if isinstance(first, dict) else None
                img_url = first.get("url") if isinstance(first, dict) else None

                if isinstance(b64_data, str) and b64_data.strip():
                    raw_bytes = base64.b64decode(b64_data.strip())
                    ct, ext = detect_image_format(raw_bytes, "image/png")
                    return ImageGenerationResult(
                        data=raw_bytes,
                        content_type=ct,
                        extension=ext,
                        provider=self.provider_name,
                        model=self._model,
                    )

                if isinstance(img_url, str) and img_url.strip():
                    dl = await client.get(img_url.strip(), follow_redirects=True)
                    if dl.status_code >= 400 or not dl.content:
                        raise MediaGenerationError(
                            f"Failed downloading Agnes generated image (HTTP {dl.status_code})."
                        )
                    ct, ext = detect_image_format(dl.content, dl.headers.get("content-type", "image/png"))
                    return ImageGenerationResult(
                        data=dl.content,
                        content_type=ct,
                        extension=ext,
                        provider=self.provider_name,
                        model=self._model,
                    )

                raise MediaGenerationError(
                    f"Agnes Image API returned no image data: {str(body)[:300]}",
                    details={"provider": self.provider_name, "model": self._model},
                )

        raise MediaGenerationError(
            last_error or "Agnes Image generation failed.",
            details={"provider": self.provider_name, "model": self._model},
        )
