"""Media storage exports and factory."""

from __future__ import annotations

import os

from storyverse.config import Settings, settings
from storyverse.core.exceptions import MediaConfigurationError
from storyverse.integrations.storage.base import MediaStorage
from storyverse.integrations.storage.local import (
    LocalMediaStorage,
    resolve_local_media_dir,
)
from storyverse.integrations.storage.supabase import SupabaseMediaStorage


def get_media_storage(app_settings: Settings = settings) -> MediaStorage:
    """FastAPI dependency selecting Supabase Storage in prod and local disk in dev."""
    provider = app_settings.media_storage_provider.strip().lower() or "auto"
    has_supabase_storage = bool(
        app_settings.supabase_url.strip() and app_settings.supabase_service_role_key.strip()
    )

    if provider == "supabase":
        return SupabaseMediaStorage(app_settings)
    if provider == "local":
        return LocalMediaStorage(app_settings)
    if provider == "auto":
        if has_supabase_storage:
            return SupabaseMediaStorage(app_settings)
        if os.getenv("VERCEL") == "1":
            raise MediaConfigurationError(
                "Vercel serverless cannot store generated images/audio on local disk. "
                "Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET "
                "in your Vercel project environment variables."
            )
        return LocalMediaStorage(app_settings)

    raise MediaConfigurationError(
        f"Unsupported MEDIA_STORAGE_PROVIDER='{provider}'. Expected 'auto', 'supabase', or 'local'."
    )


__all__ = [
    "LocalMediaStorage",
    "MediaStorage",
    "SupabaseMediaStorage",
    "get_media_storage",
    "resolve_local_media_dir",
]
