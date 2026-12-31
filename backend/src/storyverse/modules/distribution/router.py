"""FastAPI routes for direct social publishing (YouTube, Instagram, Facebook)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from storyverse.core.auth import AuthenticatedUser, get_current_user
from storyverse.modules.distribution import service
from storyverse.modules.distribution.schemas import (
    ChannelStatusResponse,
    DirectPublishRequest,
    DirectPublishResponse,
)

router = APIRouter(prefix="/distribution", tags=["Distribution"])


@router.get("/channels/status", response_model=ChannelStatusResponse)
async def get_channel_status_endpoint(
    _: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> ChannelStatusResponse:
    """Return whether YouTube, Instagram, and Facebook credentials are configured."""
    return service.get_channels_status()


@router.post("/publish", response_model=DirectPublishResponse)
async def publish_video_endpoint(
    payload: DirectPublishRequest,
    _: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> DirectPublishResponse:
    """Directly publish a rendered MP4 URL to selected social platforms."""
    return await service.publish_video_to_platforms(payload)
