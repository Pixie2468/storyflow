"""Cloudflare Workers AI image generation adapter (FLUX.1-schnell, SDXL, etc.)."""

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

_CLOUDFLARE_API_BASE = "https://api.cloudflare.com/client/v4/accounts"


def _parse_retry_after(response: httpx.Response, default_wait: float) -> float:
    raw = response.headers.get("retry-after", "").strip()
    if raw:
        try:
            return max(1.0, min(30.0, float(raw)))
        except ValueError:
            pass
    return default_wait


class CloudflareImageProvider(ImageProvider):
    """Calls Cloudflare Workers AI REST API to generate story thumbnails and portraits."""

    def __init__(self, app_settings: Settings = settings) -> None:
        self._account_id = app_settings.cloudflare_account_id.strip()
        self._api_token = app_settings.cloudflare_api_token.strip()
        self._model = app_settings.cloudflare_image_model.strip() or "@cf/black-forest-labs/flux-1-schnell"
        self._edit_model = (
            app_settings.cloudflare_edit_model.strip() or "@cf/black-forest-labs/flux-2-klein-4b"
        )
        self._default_steps = app_settings.cloudflare_image_steps
        self._timeout = app_settings.image_timeout_seconds
        self._max_retries = app_settings.ai_max_retries

    @property
    def provider_name(self) -> str:
        return "cloudflare"

    @property
    def model_name(self) -> str:
        return self._model

    def _ensure_configured(self) -> tuple[str, str]:
        if not self._account_id or not self._api_token:
            raise MediaConfigurationError(
                "Cloudflare Workers AI is not configured. Set CLOUDFLARE_ACCOUNT_ID "
                "and CLOUDFLARE_API_TOKEN in your environment or .env file."
            )
        return self._account_id, self._api_token

    def _build_payload(self, request: ImageGenerationRequest) -> dict[str, Any]:
        prompt = request.prompt.strip()
        if "flux" in self._model.lower():
            steps = request.steps if request.steps is not None else self._default_steps
            payload: dict[str, Any] = {
                "prompt": prompt,
                "steps": max(1, min(8, steps)),
            }
            if request.seed is not None:
                payload["seed"] = request.seed
            return payload

        # SDXL / Lightning / DreamShaper style models on Workers AI
        payload = {
            "prompt": prompt,
            "width": request.width,
            "height": request.height,
        }
        if request.negative_prompt:
            payload["negative_prompt"] = request.negative_prompt.strip()
        if request.steps is not None:
            payload["num_steps"] = max(1, min(20, request.steps))
        if request.seed is not None:
            payload["seed"] = request.seed
        return payload

    async def generate_image(
        self,
        request: ImageGenerationRequest,
    ) -> ImageGenerationResult:
        # FLUX.2 [klein] models require multipart/form-data instead of JSON.
        if "flux-2" in self._model.lower() or "klein" in self._model.lower():
            return await self.generate_pose_frame(
                prompt=request.prompt,
                width=request.width,
                height=request.height,
                input_image_bytes=None,
            )

        account_id, api_token = self._ensure_configured()
        url = f"{_CLOUDFLARE_API_BASE}/{account_id}/ai/run/{self._model}"
        headers = {
            "Authorization": f"Bearer {api_token}",
            "Content-Type": "application/json",
        }
        payload = self._build_payload(request)

        max_attempts = max(1, self._max_retries + 1)
        last_error: str = ""

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            for attempt in range(max_attempts):
                try:
                    response = await client.post(url, headers=headers, json=payload)
                except httpx.RequestError as exc:
                    last_error = f"Cloudflare image request failed: {exc}"
                    if attempt + 1 < max_attempts:
                        await asyncio.sleep(1.5 * (attempt + 1))
                        continue
                    raise MediaGenerationError(
                        last_error,
                        details={"provider": self.provider_name, "model": self._model},
                    ) from exc

                if response.status_code in {429, 500, 502, 503, 504} and attempt + 1 < max_attempts:
                    wait_sec = _parse_retry_after(response, 2.0 * (attempt + 1))
                    logger.warning(
                        "Transient Cloudflare AI failure (%s) on attempt %d/%d (%s); retrying in %.1fs",
                        response.status_code,
                        attempt + 1,
                        max_attempts,
                        response.text[:220].replace("\n", " "),
                        wait_sec,
                    )
                    await asyncio.sleep(wait_sec)
                    continue

                if response.status_code >= 400:
                    body_preview = response.text[:500]
                    raise MediaGenerationError(
                        f"Cloudflare Workers AI returned HTTP {response.status_code}: {body_preview}",
                        details={"provider": self.provider_name, "model": self._model},
                    )

                content_type = response.headers.get("content-type", "")
                if content_type.startswith("image/"):
                    raw_bytes = response.content
                    if not raw_bytes:
                        raise MediaGenerationError("Cloudflare Workers AI returned empty image bytes.")
                    detected_ct, ext = detect_image_format(raw_bytes, content_type)
                    return ImageGenerationResult(
                        data=raw_bytes,
                        content_type=detected_ct,
                        extension=ext,
                        provider=self.provider_name,
                        model=self._model,
                    )

                # FLUX models return JSON: {"success": true, "result": {"image": "<base64>"}}
                try:
                    body = response.json()
                except ValueError as exc:
                    raise MediaGenerationError(
                        f"Unexpected non-JSON Cloudflare Workers AI response (content-type={content_type})."
                    ) from exc

                if not body.get("success", False):
                    errors = body.get("errors") or body.get("messages") or body
                    raise MediaGenerationError(
                        f"Cloudflare Workers AI image error: {errors}",
                        details={"provider": self.provider_name, "model": self._model},
                    )

                result_obj = body.get("result") or {}
                b64_image = result_obj.get("image") if isinstance(result_obj, dict) else None
                if not isinstance(b64_image, str) or not b64_image.strip():
                    raise MediaGenerationError(
                        "Cloudflare Workers AI succeeded but returned no 'result.image' payload.",
                        details={"provider": self.provider_name, "model": self._model},
                    )

                try:
                    raw_bytes = base64.b64decode(b64_image.strip())
                except Exception as exc:
                    raise MediaGenerationError(
                        "Failed to decode base64 image from Cloudflare Workers AI."
                    ) from exc

                detected_ct, ext = detect_image_format(raw_bytes, "image/jpeg")
                return ImageGenerationResult(
                    data=raw_bytes,
                    content_type=detected_ct,
                    extension=ext,
                    provider=self.provider_name,
                    model=self._model,
                )

        raise MediaGenerationError(
            last_error or "Cloudflare Workers AI image generation failed.",
            details={"provider": self.provider_name, "model": self._model},
        )

    async def generate_pose_frame(
        self,
        *,
        prompt: str,
        width: int,
        height: int,
        input_image_bytes: bytes | None = None,
    ) -> ImageGenerationResult:
        """Generate a scene frame or consistent-character pose edit via FLUX.2 [klein] 4B.

        Passing `input_image_bytes` sends `input_image_0` as multipart/form-data so the
        same character, outfit, lighting, and background carry over cleanly across poses.
        """
        account_id, api_token = self._ensure_configured()
        url = f"{_CLOUDFLARE_API_BASE}/{account_id}/ai/run/{self._edit_model}"
        headers = {"Authorization": f"Bearer {api_token}"}
        form_data = {
            "prompt": prompt.strip(),
            "width": str(width),
            "height": str(height),
        }
        files = (
            {"input_image_0": ("frame0.jpg", input_image_bytes, "image/jpeg")}
            if input_image_bytes is not None
            else None
        )

        max_attempts = max(1, self._max_retries + 1)
        last_error = ""
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            for attempt in range(max_attempts):
                try:
                    response = await client.post(
                        url,
                        headers=headers,
                        data=form_data,
                        files=files,
                    )
                except httpx.RequestError as exc:
                    last_error = f"Cloudflare FLUX.2 pose request failed: {exc}"
                    if attempt + 1 < max_attempts:
                        await asyncio.sleep(1.5 * (attempt + 1))
                        continue
                    raise MediaGenerationError(
                        last_error,
                        details={"provider": self.provider_name, "model": self._edit_model},
                    ) from exc

                if response.status_code in {429, 500, 502, 503, 504} and attempt + 1 < max_attempts:
                    wait_sec = _parse_retry_after(response, 2.5 * (attempt + 1))
                    logger.warning(
                        "Transient Cloudflare FLUX.2 failure (%s) on attempt %d/%d (%s); retrying in %.1fs",
                        response.status_code,
                        attempt + 1,
                        max_attempts,
                        response.text[:220].replace("\n", " "),
                        wait_sec,
                    )
                    await asyncio.sleep(wait_sec)
                    continue

                if response.status_code == 429 and input_image_bytes is None:
                    fallback_model = "@cf/black-forest-labs/flux-1-schnell"
                    if self._edit_model.lower() != fallback_model:
                        logger.warning(
                            "Cloudflare %s returned 429 (%s); falling back to %s for base frame.",
                            self._edit_model,
                            response.text[:220].replace("\n", " "),
                            fallback_model,
                        )
                        return await self._generate_schnell_fallback(
                            account_id=account_id,
                            api_token=api_token,
                            model=fallback_model,
                            prompt=prompt,
                        )

                if response.status_code >= 400:
                    raise MediaGenerationError(
                        f"Cloudflare FLUX.2 returned HTTP {response.status_code}: {response.text[:400]}",
                        details={"provider": self.provider_name, "model": self._edit_model},
                    )

                try:
                    body = response.json()
                except ValueError as exc:
                    raise MediaGenerationError(
                        "Unexpected non-JSON response from Cloudflare FLUX.2."
                    ) from exc

                result_obj = body.get("result") or {}
                b64_image = result_obj.get("image") if isinstance(result_obj, dict) else None
                if not isinstance(b64_image, str) or not b64_image.strip():
                    raise MediaGenerationError(
                        f"Cloudflare FLUX.2 returned no image payload: {str(body)[:300]}",
                        details={"provider": self.provider_name, "model": self._edit_model},
                    )
                raw_bytes = base64.b64decode(b64_image.strip())
                detected_ct, ext = detect_image_format(raw_bytes, "image/jpeg")
                return ImageGenerationResult(
                    data=raw_bytes,
                    content_type=detected_ct,
                    extension=ext,
                    provider=self.provider_name,
                    model=self._edit_model,
                )

        raise MediaGenerationError(
            last_error or "Cloudflare FLUX.2 pose generation failed.",
            details={"provider": self.provider_name, "model": self._edit_model},
        )

    async def _generate_schnell_fallback(
        self,
        *,
        account_id: str,
        api_token: str,
        model: str,
        prompt: str,
    ) -> ImageGenerationResult:
        """Fallback to cheaper FLUX.1-schnell JSON endpoint when FLUX.2 hits HTTP 429."""
        url = f"{_CLOUDFLARE_API_BASE}/{account_id}/ai/run/{model}"
        headers = {
            "Authorization": f"Bearer {api_token}",
            "Content-Type": "application/json",
        }
        payload = {"prompt": prompt.strip(), "steps": max(1, min(4, self._default_steps))}
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.post(url, headers=headers, json=payload)
        if response.status_code >= 400:
            raise MediaGenerationError(
                f"Cloudflare fallback {model} returned HTTP {response.status_code}: {response.text[:350]}",
                details={"provider": self.provider_name, "model": model},
            )
        body = response.json()
        result_obj = body.get("result") or {}
        b64_image = result_obj.get("image") if isinstance(result_obj, dict) else None
        if not isinstance(b64_image, str) or not b64_image.strip():
            raise MediaGenerationError(
                f"Cloudflare fallback {model} returned no image payload.",
                details={"provider": self.provider_name, "model": model},
            )
        raw_bytes = base64.b64decode(b64_image.strip())
        detected_ct, ext = detect_image_format(raw_bytes, "image/jpeg")
        return ImageGenerationResult(
            data=raw_bytes,
            content_type=detected_ct,
            extension=ext,
            provider=self.provider_name,
            model=model,
        )
