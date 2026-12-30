"""ZSky AI video generation adapter (REST API key OR official MCP OAuth token).

Supports both official ZSky paths:
1. REST API (`ZSKY_API_KEY` = `zsky_live_...`, header `X-API-Key`):
   - `POST {api_base_url}/v1/videos/generate`
   - `GET  {api_base_url}/v1/jobs/{job_id}`
2. Hosted MCP (`ZSKY_MCP_TOKEN` from OAuth 2.1 PKCE via `scripts/zsky_login.py`):
   - Streamable HTTP JSON-RPC (`POST {mcp_url}`) calling `zsky_generate_video`,
     `zsky_check_status`, and `zsky_show_result` (plus `zsky_generate_image` ->
     `zsky_animate_image` for consistent-character image-to-video handoffs).

Note on free-tier ending cards: ZSky free videos append a short `zsky.ai` ending
title card. `zsky_trim_end_seconds` defaults to `0.0` so nothing is stripped unless
you explicitly enable it after checking ZSky's terms.
"""

from __future__ import annotations

import json
import logging
import re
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

_URL_RE = re.compile(r"https?://[^\s\"'<>)\]]+")
_JOB_ID_RE = re.compile(r"(?:job[_ -]?id|id)\s*[:=]\s*['\"]?([a-zA-Z0-9_-]{8,})", re.IGNORECASE)


def _normalize_status(raw: str) -> Literal["queued", "running", "completed", "failed"]:
    val = raw.strip().lower()
    if val in {"completed", "complete", "succeeded", "success", "done", "ready", "finished"}:
        return "completed"
    if val in {"failed", "fail", "error", "cancelled", "canceled", "rejected"}:
        return "failed"
    if val in {"queued", "pending", "submitted", "created", "waiting"}:
        return "queued"
    return "running"


def _clamp_zsky_duration(duration_seconds: float, mode: str) -> int:
    """Keep duration within ZSky's free/fast bounds (1–10s, default 5s for free tier)."""
    if mode == "quality":
        for opt in (5, 7, 10):
            if duration_seconds <= opt + 0.5:
                return opt
        return 10
    return max(3, min(5, round(duration_seconds))) if duration_seconds <= 5.5 else max(3, min(10, round(duration_seconds)))


def _normalize_aspect_ratio(aspect_ratio: str) -> str:
    ar = aspect_ratio.strip()
    if ar in {"16:9", "9:16", "1:1", "4:3", "3:4"}:
        return ar
    return "16:9"


def _parse_mcp_response(resp: httpx.Response) -> dict[str, Any]:
    """Parse Streamable HTTP MCP response (handles both JSON and SSE `data:` payloads)."""
    ctype = resp.headers.get("content-type", "").lower()
    if "text/event-stream" in ctype or resp.text.lstrip().startswith("event:") or resp.text.lstrip().startswith("data:"):
        last_obj: dict[str, Any] | None = None
        for line in resp.text.splitlines():
            stripped = line.strip()
            if not stripped.startswith("data:"):
                continue
            raw_json = stripped.removeprefix("data:").strip()
            if not raw_json or raw_json == "[DONE]":
                continue
            try:
                parsed = json.loads(raw_json)
            except ValueError:
                continue
            if isinstance(parsed, dict):
                last_obj = parsed
        if last_obj is None:
            raise MediaGenerationError(f"ZSky MCP returned unparseable SSE body: {resp.text[:250]}")
        return last_obj

    try:
        parsed = resp.json()
    except ValueError as exc:
        raise MediaGenerationError(f"ZSky MCP returned non-JSON body: {resp.text[:250]}") from exc
    if not isinstance(parsed, dict):
        raise MediaGenerationError("ZSky MCP returned unexpected JSON shape.")
    return parsed


def _extract_tool_payload(rpc_body: dict[str, Any]) -> tuple[dict[str, Any], str]:
    """Extract structured dict and plain text from a JSON-RPC MCP `tools/call` response."""
    if "error" in rpc_body and isinstance(rpc_body["error"], dict):
        err = rpc_body["error"]
        msg = str(err.get("message") or err)
        code = err.get("code")
        raise MediaGenerationError(
            f"ZSky MCP error ({code}): {msg}",
            details={"provider": "zsky", "status_code": 400, "retryable": False},
        )

    result = rpc_body.get("result") or {}
    if not isinstance(result, dict):
        return {}, str(result)

    if result.get("isError"):
        parts = [
            str(item.get("text") or "")
            for item in (result.get("content") or [])
            if isinstance(item, dict)
        ]
        err_text = " ".join(p for p in parts if p).strip() or "ZSky MCP tool failed."
        raise MediaGenerationError(
            f"ZSky MCP tool error: {err_text[:350]}",
            details={"provider": "zsky", "retryable": "queue" in err_text.lower() or "limit" in err_text.lower()},
        )

    structured = result.get("structuredContent")
    text_parts: list[str] = []
    for item in result.get("content") or []:
        if isinstance(item, dict) and item.get("type") == "text":
            text_parts.append(str(item.get("text") or ""))
    joined_text = "\n".join(text_parts).strip()

    if isinstance(structured, dict):
        return structured, joined_text

    # Many MCP tools embed a JSON object inside the first text content block.
    if joined_text.startswith("{"):
        try:
            parsed = json.loads(joined_text)
            if isinstance(parsed, dict):
                return parsed, joined_text
        except ValueError:
            pass
    return {}, joined_text


def _find_media_url(data: dict[str, Any], text: str = "") -> str | None:
    """Locate a downloadable MP4/image URL inside ZSky REST or MCP payloads."""
    for key in ("video_url", "output_url", "download_url", "result_url", "url", "asset_url"):
        val = data.get(key)
        if isinstance(val, str) and val.strip().startswith(("http://", "https://")):
            return val.strip()
    for nested_key in ("result", "output", "media", "data"):
        nested = data.get(nested_key)
        if isinstance(nested, dict):
            found = _find_media_url(nested)
            if found:
                return found
    if isinstance(data.get("outputs"), list):
        for entry in data["outputs"]:
            if isinstance(entry, dict):
                found = _find_media_url(entry)
                if found:
                    return found
            elif isinstance(entry, str) and entry.startswith(("http://", "https://")):
                return entry
    if text:
        urls = _URL_RE.findall(text)
        mp4_urls = [u for u in urls if ".mp4" in u.lower() or "video" in u.lower() or "download" in u.lower()]
        if mp4_urls:
            return mp4_urls[0]
        if urls:
            return urls[0]
    return None


def _find_job_id(data: dict[str, Any], text: str = "") -> str:
    for key in ("job_id", "id", "task_id", "source_job_id"):
        val = data.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    for nested_key in ("result", "job", "data"):
        nested = data.get(nested_key)
        if isinstance(nested, dict):
            found = _find_job_id(nested)
            if found:
                return found
    if text:
        m = _JOB_ID_RE.search(text)
        if m:
            return m.group(1).strip()
    return ""


class ZSkyVideoProvider(VideoProvider):
    """Calls ZSky AI via REST (`ZSKY_API_KEY`) or official hosted MCP (`ZSKY_MCP_TOKEN`)."""

    def __init__(self, app_settings: Settings = settings) -> None:
        self._api_key = app_settings.zsky_api_key.strip()
        self._mcp_token = app_settings.zsky_mcp_token.strip()
        self._refresh_token = app_settings.zsky_refresh_token.strip()
        self._oauth_client_id = app_settings.zsky_oauth_client_id.strip()
        self._api_base = (
            app_settings.zsky_api_base_url.strip().rstrip("/") or "https://zsky.ai/api"
        )
        self._mcp_url = app_settings.zsky_mcp_url.strip() or "https://zsky.ai/mcp"
        self._mode = (app_settings.zsky_mode.strip().lower() or "fast")
        self._timeout = app_settings.zsky_timeout_seconds
        self._last_completed_urls: dict[str, str] = {}
        self._rpc_id = 0

    @property
    def auth_mode(self) -> Literal["api_key", "mcp", "none"]:
        if self._api_key:
            return "api_key"
        if self._mcp_token:
            return "mcp"
        return "none"

    @property
    def provider_name(self) -> str:
        return "zsky"

    @property
    def model_name(self) -> str:
        return f"zsky-{self._mode}"

    @property
    def is_configured(self) -> bool:
        return self.auth_mode != "none"

    def _ensure_configured(self) -> None:
        if not self.is_configured:
            raise MediaConfigurationError(
                "ZSky AI is not configured. Either run `python backend/scripts/zsky_login.py` "
                "to obtain ZSKY_MCP_TOKEN (free tier OAuth 2.1 PKCE), or set ZSKY_API_KEY."
            )

    def _rest_headers(self) -> dict[str, str]:
        return {
            "X-API-Key": self._api_key,
            "Content-Type": "application/json",
            "User-Agent": "StoryVerse/1.0",
        }

    def _mcp_headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._mcp_token}",
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "User-Agent": "StoryVerse/1.0",
        }

    async def _try_refresh_mcp_token(self) -> bool:
        """Silently exchange `ZSKY_REFRESH_TOKEN` for a fresh access token when 401 happens."""
        if not (self._refresh_token and self._oauth_client_id):
            return False
        token_url = "https://mcp.zsky.ai/token"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    token_url,
                    data={
                        "grant_type": "refresh_token",
                        "refresh_token": self._refresh_token,
                        "client_id": self._oauth_client_id,
                        "resource": self._mcp_url,
                    },
                    headers={"Content-Type": "application/x-www-form-urlencoded"},
                )
            if resp.status_code >= 400:
                logger.warning("ZSky token refresh failed (HTTP %s): %s", resp.status_code, resp.text[:200])
                return False
            data = resp.json()
            new_access = str(data.get("access_token") or "").strip()
            if not new_access:
                return False
            self._mcp_token = new_access
            new_refresh = str(data.get("refresh_token") or "").strip()
            if new_refresh:
                self._refresh_token = new_refresh
            logger.info("Refreshed ZSky MCP access token successfully.")
            return True
        except Exception as exc:
            logger.warning("ZSky token refresh error: %s", exc)
            return False

    async def _call_mcp_tool(
        self,
        tool_name: str,
        arguments: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        self._rpc_id += 1
        payload = {
            "jsonrpc": "2.0",
            "id": self._rpc_id,
            "method": "tools/call",
            "params": {
                "name": tool_name,
                "arguments": arguments,
            },
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(
                    self._mcp_url,
                    headers=self._mcp_headers(),
                    json=payload,
                )
                if resp.status_code == 401 and await self._try_refresh_mcp_token():
                    resp = await client.post(
                        self._mcp_url,
                        headers=self._mcp_headers(),
                        json=payload,
                    )
        except httpx.RequestError as exc:
            raise MediaGenerationError(
                f"Cannot reach ZSky MCP ({self._mcp_url}): {exc}",
                details={"provider": self.provider_name, "retryable": True},
            ) from exc

        if resp.status_code in {401, 403}:
            raise MediaGenerationError(
                f"ZSky MCP auth failed (HTTP {resp.status_code}). Re-run `python backend/scripts/zsky_login.py` to refresh ZSKY_MCP_TOKEN.",
                details={"provider": self.provider_name, "status_code": resp.status_code, "retryable": False},
            )
        if resp.status_code == 429 or resp.status_code >= 500:
            raise MediaGenerationError(
                f"ZSky MCP temporary error (HTTP {resp.status_code}): {resp.text[:250]}",
                details={"provider": self.provider_name, "status_code": resp.status_code, "retryable": True},
            )
        if resp.status_code >= 400:
            raise MediaGenerationError(
                f"ZSky MCP rejected call (HTTP {resp.status_code}): {resp.text[:300]}",
                details={"provider": self.provider_name, "status_code": resp.status_code, "retryable": False},
            )
        rpc_body = _parse_mcp_response(resp)
        return _extract_tool_payload(rpc_body)

    async def check_health(self) -> VideoWorkerHealth:
        if not self.is_configured:
            return VideoWorkerHealth(
                configured=False,
                online=False,
                provider=self.provider_name,
                model=self.model_name,
                error="Set ZSKY_MCP_TOKEN (free OAuth via scripts/zsky_login.py) or ZSKY_API_KEY.",
            )
        mode_label = "REST API" if self.auth_mode == "api_key" else "Official MCP (OAuth)"
        return VideoWorkerHealth(
            configured=True,
            online=True,
            provider=self.provider_name,
            model=self.model_name,
            gpu_name=f"ZSky AI Cloud (720P · 5s · synced audio · {mode_label})",
            queue_size=0,
        )

    async def submit_image_for_handoff(
        self,
        *,
        prompt: str,
        aspect_ratio: str = "16:9",
    ) -> str | None:
        """Create a ZSky still image job and return its `source_job_id` for `zsky_animate_image`."""
        self._ensure_configured()
        ar = _normalize_aspect_ratio(aspect_ratio)
        if self.auth_mode == "mcp":
            try:
                data, text = await self._call_mcp_tool(
                    "zsky_generate_image",
                    {"prompt": prompt.strip()[:1200], "aspect_ratio": ar},
                )
                return _find_job_id(data, text) or None
            except Exception as exc:
                logger.warning("ZSky image handoff skipped (%s); falling back to T2V.", exc)
                return None

        width, height = (1280, 720) if ar == "16:9" else ((720, 1280) if ar == "9:16" else (1024, 1024))
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(
                    f"{self._api_base}/v1/images/generate",
                    headers=self._rest_headers(),
                    json={"prompt": prompt.strip()[:1200], "width": width, "height": height},
                )
            if resp.status_code >= 400:
                return None
            return _find_job_id(resp.json()) or None
        except Exception as exc:
            logger.warning("ZSky REST image handoff skipped (%s); falling back to T2V.", exc)
            return None

    async def submit_clip(
        self,
        request: VideoClipRequest,
        *,
        source_job_id: str | None = None,
    ) -> VideoJobSubmission:
        self._ensure_configured()
        duration = _clamp_zsky_duration(request.duration_seconds, self._mode)
        ar = _normalize_aspect_ratio(request.aspect_ratio)
        if ar not in {"16:9", "9:16", "1:1"}:
            ar = "16:9"
        clean_prompt = request.prompt.strip()[:1950]

        if self.auth_mode == "mcp":
            args: dict[str, Any] = {
                "prompt": clean_prompt,
                "duration_seconds": duration,
                "aspect_ratio": ar,
                "mode": self._mode,
            }
            if self._mode != "cinema":
                args["resolution"] = "720p"

            if source_job_id:
                try:
                    data, text = await self._call_mcp_tool(
                        "zsky_animate_image",
                        {**args, "source_job_id": source_job_id},
                    )
                except MediaGenerationError as anim_exc:
                    if "not completed" in str(anim_exc).lower():
                        logger.warning(
                            "ZSky source image %s not ready yet; using zsky_generate_video directly.",
                            source_job_id,
                        )
                        data, text = await self._call_mcp_tool("zsky_generate_video", args)
                    else:
                        raise
            else:
                data, text = await self._call_mcp_tool("zsky_generate_video", args)
            job_id = _find_job_id(data, text)
            if not job_id:
                raise MediaGenerationError(
                    f"ZSky MCP did not return a job_id: {(text or str(data))[:280]}"
                )
            status = _normalize_status(str(data.get("status") or "queued"))
            return VideoJobSubmission(
                external_job_id=job_id,
                status=status,
                provider=self.provider_name,
                model=self.model_name,
            )

        payload: dict[str, Any] = {
            "prompt": clean_prompt,
            "duration": duration,
            "aspect_ratio": ar,
            "mode": self._mode,
        }
        if source_job_id:
            payload["source_job_id"] = source_job_id

        url = f"{self._api_base}/v1/videos/generate"
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(url, headers=self._rest_headers(), json=payload)
        except httpx.RequestError as exc:
            raise MediaGenerationError(
                f"Cannot reach ZSky REST API: {exc}",
                details={"provider": self.provider_name, "retryable": True},
            ) from exc

        if resp.status_code in {401, 403}:
            raise MediaGenerationError(
                f"ZSky API authentication failed (HTTP {resp.status_code}): {resp.text[:250]}",
                details={"provider": self.provider_name, "status_code": resp.status_code, "retryable": False},
            )
        if resp.status_code == 429 or resp.status_code >= 500:
            raise MediaGenerationError(
                f"ZSky API temporary error (HTTP {resp.status_code}): {resp.text[:250]}",
                details={"provider": self.provider_name, "status_code": resp.status_code, "retryable": True},
            )
        if resp.status_code >= 400:
            raise MediaGenerationError(
                f"ZSky API rejected request (HTTP {resp.status_code}): {resp.text[:300]}",
                details={"provider": self.provider_name, "status_code": resp.status_code, "retryable": False},
            )

        try:
            data = resp.json()
        except ValueError as exc:
            raise MediaGenerationError("ZSky API returned non-JSON response.") from exc
        job_id = _find_job_id(data)
        if not job_id:
            raise MediaGenerationError(f"ZSky API did not return a job_id: {str(data)[:250]}")
        status = _normalize_status(str(data.get("status") or "queued"))
        return VideoJobSubmission(
            external_job_id=job_id,
            status=status,
            provider=self.provider_name,
            model=self.model_name,
        )

    async def get_status(self, external_job_id: str) -> VideoJobStatus:
        self._ensure_configured()

        if self.auth_mode == "mcp":
            try:
                data, text = await self._call_mcp_tool(
                    "zsky_check_status",
                    {"job_id": external_job_id},
                )
            except MediaGenerationError as exc:
                details = exc.details if isinstance(exc.details, dict) else {}
                if details.get("status_code") in {401, 403}:
                    return VideoJobStatus(
                        external_job_id=external_job_id,
                        status="failed",
                        error=str(exc),
                        model=self.model_name,
                    )
                # Transient network/queue polling issue — stay running softly.
                return VideoJobStatus(
                    external_job_id=external_job_id,
                    status="running",
                    progress_pct=20,
                    model=self.model_name,
                )

            raw_status = str(data.get("status") or "")
            if not raw_status and text:
                lower = text.lower()
                if "completed" in lower or "ready" in lower or "succeeded" in lower:
                    raw_status = "completed"
                elif "failed" in lower or "error" in lower:
                    raw_status = "failed"
                elif "queued" in lower or "pending" in lower:
                    raw_status = "queued"
                else:
                    raw_status = "running"

            status = _normalize_status(raw_status or "running")
            output_url = _find_media_url(data, text)
            if status == "completed" and not output_url:
                try:
                    res_data, res_text = await self._call_mcp_tool(
                        "zsky_show_result",
                        {"job_id": external_job_id},
                    )
                    output_url = _find_media_url(res_data, res_text)
                except Exception as show_exc:
                    logger.warning("ZSky show_result lookup failed for %s: %s", external_job_id, show_exc)
            if output_url:
                self._last_completed_urls[external_job_id] = output_url

            error = str(data.get("error") or data.get("message") or "").strip() or None
            if status != "failed":
                queue_msg = str(data.get("queue_message") or "").strip()
                if queue_msg:
                    logger.info("ZSky job %s (%s): %s", external_job_id, status, queue_msg)
                error = None
            elif not error and text:
                error = text[:300]
            return VideoJobStatus(
                external_job_id=external_job_id,
                status=status,
                progress_pct=100 if status == "completed" else int(data.get("progress") or data.get("progress_pct") or 20),
                error=error,
                model=self.model_name,
                output_url=output_url,
            )

        url = f"{self._api_base}/v1/jobs/{external_job_id}"
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.get(url, headers=self._rest_headers())
        except httpx.RequestError as exc:
            raise MediaGenerationError(
                f"Failed polling ZSky job {external_job_id}: {exc}",
                details={"provider": self.provider_name, "retryable": True},
            ) from exc

        if resp.status_code == 429 or resp.status_code >= 500:
            return VideoJobStatus(
                external_job_id=external_job_id,
                status="running",
                progress_pct=20,
                model=self.model_name,
            )
        if resp.status_code >= 400:
            return VideoJobStatus(
                external_job_id=external_job_id,
                status="failed",
                error=f"ZSky poll HTTP {resp.status_code}: {resp.text[:250]}",
                model=self.model_name,
            )

        data = resp.json()
        status = _normalize_status(str(data.get("status") or "running"))
        output_url = _find_media_url(data)
        if output_url:
            self._last_completed_urls[external_job_id] = output_url
        error = str(data.get("error") or data.get("message") or "").strip() or None
        if status != "failed":
            error = None
        return VideoJobStatus(
            external_job_id=external_job_id,
            status=status,
            progress_pct=100 if status == "completed" else int(data.get("progress") or data.get("progress_pct") or 20),
            error=error,
            model=self.model_name,
            output_url=output_url,
        )

    async def download_clip(
        self,
        external_job_id: str,
        *,
        output_url: str | None = None,
    ) -> bytes:
        url = (output_url or self._last_completed_urls.get(external_job_id) or "").strip()
        if not url:
            status = await self.get_status(external_job_id)
            url = (status.output_url or "").strip()
        if not url:
            raise MediaGenerationError(
                f"ZSky job {external_job_id} completed without a downloadable video URL."
            )
        try:
            async with httpx.AsyncClient(timeout=120.0, follow_redirects=True) as client:
                resp = await client.get(url)
        except httpx.RequestError as exc:
            raise MediaGenerationError(
                f"Failed downloading ZSky MP4 for {external_job_id}: {exc}"
            ) from exc
        if resp.status_code >= 400 or not resp.content:
            raise MediaGenerationError(
                f"ZSky MP4 download returned HTTP {resp.status_code}."
            )
        return resp.content
