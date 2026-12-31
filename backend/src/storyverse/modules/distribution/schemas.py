"""Pydantic schemas for direct social publishing (YouTube, Instagram, Facebook)."""

from __future__ import annotations

import uuid
from typing import Literal

from pydantic import BaseModel, Field

SocialChannelId = Literal["youtube", "instagram", "facebook"]


class ChannelStatusItem(BaseModel):
    platform: SocialChannelId
    configured: bool
    missing_env: list[str] = Field(default_factory=list)
    note: str = ""


class ChannelStatusResponse(BaseModel):
    channels: list[ChannelStatusItem] = Field(default_factory=list)


class DirectPublishRequest(BaseModel):
    story_id: uuid.UUID
    video_url: str = Field(..., min_length=8, max_length=1024)
    title: str = Field(..., min_length=1, max_length=100)
    description: str = Field(default="", max_length=2200)
    tags: list[str] = Field(default_factory=list)
    platforms: list[SocialChannelId] = Field(..., min_length=1)
    privacy_status: Literal["public", "unlisted", "private"] = "public"
    share_to_feed: bool = True


class PlatformPublishResult(BaseModel):
    platform: SocialChannelId
    status: Literal["published", "failed", "not_configured"]
    external_post_id: str | None = None
    external_post_url: str | None = None
    message: str = ""


class DirectPublishResponse(BaseModel):
    story_id: uuid.UUID
    results: list[PlatformPublishResult] = Field(default_factory=list)
