"""Provider-agnostic media object storage interface."""

from __future__ import annotations

from abc import ABC, abstractmethod


class MediaStorage(ABC):
    """Stores generated images and audio and returns a durable public URL."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Identifier stored alongside generated media metadata."""

    @abstractmethod
    async def upload_bytes(
        self,
        *,
        path: str,
        data: bytes,
        content_type: str,
    ) -> str:
        """Upload raw bytes to `path` and return a public URL."""

    @abstractmethod
    async def delete(self, *, path: str) -> None:
        """Delete an object at `path` if it exists."""
