"""Local filesystem media storage adapter for local development."""

from __future__ import annotations

import asyncio
from pathlib import Path

from storyverse.config import Settings, settings
from storyverse.integrations.storage.base import MediaStorage


def resolve_local_media_dir(app_settings: Settings = settings) -> Path:
    """Resolve the local directory used to store and serve generated media in dev."""
    configured = app_settings.static_dir.strip()
    if configured:
        return Path(configured).expanduser().resolve()
    return (Path(__file__).resolve().parents[4] / "media").resolve()


class LocalMediaStorage(MediaStorage):
    """Writes generated assets to disk and serves them under `/media/...` in dev."""

    def __init__(self, app_settings: Settings = settings) -> None:
        self._root = resolve_local_media_dir(app_settings)
        self._public_base = (
            app_settings.media_public_base_url.strip().rstrip("/") or "http://localhost:8001"
        )

    @property
    def provider_name(self) -> str:
        return "local"

    def _safe_target(self, path: str) -> Path:
        cleaned = path.lstrip("/").replace("\\", "/")
        target = (self._root / cleaned).resolve()
        if self._root not in target.parents and target != self._root:
            raise ValueError(f"Invalid media storage path: {path}")
        return target

    async def upload_bytes(
        self,
        *,
        path: str,
        data: bytes,
        content_type: str,
    ) -> str:
        _ = content_type
        target = self._safe_target(path)

        def _write() -> None:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)

        await asyncio.to_thread(_write)
        normalized_rel = path.lstrip("/").replace("\\", "/")
        return f"{self._public_base}/media/{normalized_rel}"

    async def delete(self, *, path: str) -> None:
        target = self._safe_target(path)

        def _unlink() -> None:
            if target.exists():
                target.unlink()

        await asyncio.to_thread(_unlink)
