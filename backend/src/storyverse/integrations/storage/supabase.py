"""Supabase Storage adapter using the REST API (ideal for Vercel serverless)."""

from __future__ import annotations

import logging
from urllib.parse import quote

import httpx

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError, MediaGenerationError
from storyverse.integrations.storage.base import MediaStorage

logger = logging.getLogger(__name__)


class SupabaseMediaStorage(MediaStorage):
    """Uploads generated images and audio to a public Supabase Storage bucket."""

    def __init__(self, app_settings: Settings = settings) -> None:
        self._supabase_url = app_settings.supabase_url.strip().rstrip("/")
        self._service_key = app_settings.supabase_service_role_key.strip()
        self._bucket = app_settings.supabase_storage_bucket.strip() or "storyverse-media"

    @property
    def provider_name(self) -> str:
        return "supabase"

    def _ensure_configured(self) -> tuple[str, str, str]:
        if not self._supabase_url or not self._service_key:
            raise MediaConfigurationError(
                "Supabase Storage is not configured. Set SUPABASE_URL, "
                "SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET "
                "(recommended for Vercel production)."
            )
        return self._supabase_url, self._service_key, self._bucket

    def _encode_path(self, path: str) -> str:
        cleaned = path.lstrip("/")
        return "/".join(quote(part, safe="-_.") for part in cleaned.split("/"))

    async def upload_bytes(
        self,
        *,
        path: str,
        data: bytes,
        content_type: str,
    ) -> str:
        supabase_url, service_key, bucket = self._ensure_configured()
        encoded_path = self._encode_path(path)
        upload_url = f"{supabase_url}/storage/v1/object/{bucket}/{encoded_path}"
        headers = {
            "apikey": service_key,
            "Content-Type": content_type,
            "x-upsert": "true",
        }
        # New Supabase Secret keys (`sb_secret_...`) use `apikey` only; legacy `service_role` JWTs use Bearer too.
        if not service_key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {service_key}"

        async with httpx.AsyncClient(timeout=60.0) as client:
            try:
                response = await client.post(upload_url, headers=headers, content=data)
            except httpx.RequestError as exc:
                raise MediaGenerationError(
                    f"Failed to upload media to Supabase Storage: {exc}",
                    details={"provider": self.provider_name, "bucket": bucket},
                ) from exc

        if response.status_code >= 400:
            raise MediaGenerationError(
                f"Supabase Storage upload failed (HTTP {response.status_code}): {response.text[:400]}",
                details={"provider": self.provider_name, "bucket": bucket, "path": encoded_path},
            )

        return f"{supabase_url}/storage/v1/object/public/{bucket}/{encoded_path}"

    async def create_signed_upload_url(
        self,
        *,
        path: str,
    ) -> tuple[str, str]:
        """Mint a short-lived Supabase Storage signed upload URL (bypasses Vercel 4.5MB limit).

        Returns `(signed_put_url, public_url)`.
        """
        supabase_url, service_key, bucket = self._ensure_configured()
        encoded_path = self._encode_path(path)
        sign_endpoint = f"{supabase_url}/storage/v1/object/upload/sign/{bucket}/{encoded_path}"
        headers = {
            "apikey": service_key,
            "Content-Type": "application/json",
            "x-upsert": "true",
        }
        if not service_key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {service_key}"

        async with httpx.AsyncClient(timeout=30.0) as client:
            try:
                response = await client.post(sign_endpoint, headers=headers, json={})
            except httpx.RequestError as exc:
                raise MediaGenerationError(
                    f"Failed to create Supabase signed upload URL: {exc}",
                    details={"provider": self.provider_name, "bucket": bucket},
                ) from exc

        if response.status_code >= 400:
            raise MediaGenerationError(
                f"Supabase signed upload URL failed (HTTP {response.status_code}): {response.text[:300]}",
                details={"provider": self.provider_name, "bucket": bucket, "path": encoded_path},
            )

        body = response.json()
        raw_url = str(body.get("url") or "").strip()
        if not raw_url:
            raise MediaGenerationError(
                "Supabase signed upload URL response did not include 'url'.",
                details={"provider": self.provider_name, "bucket": bucket},
            )
        if raw_url.startswith("http"):
            signed_url = raw_url
        elif raw_url.startswith("/storage/v1/"):
            signed_url = f"{supabase_url}{raw_url}"
        else:
            signed_url = f"{supabase_url}/storage/v1/{raw_url.lstrip('/')}"
        public_url = f"{supabase_url}/storage/v1/object/public/{bucket}/{encoded_path}"
        return signed_url, public_url

    async def delete(self, *, path: str) -> None:
        supabase_url, service_key, bucket = self._ensure_configured()
        encoded_path = self._encode_path(path)
        delete_url = f"{supabase_url}/storage/v1/object/{bucket}/{encoded_path}"
        headers = {"apikey": service_key}
        if not service_key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {service_key}"
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.delete(delete_url, headers=headers)
            if response.status_code >= 400 and response.status_code != 404:
                logger.warning(
                    "Supabase Storage delete failed (HTTP %s) for %s: %s",
                    response.status_code,
                    encoded_path,
                    response.text[:200],
                )
