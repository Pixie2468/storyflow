"""Pydantic schemas for direct publishing, multi-account management, scheduling, todos & analytics."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

SocialChannelId = Literal["youtube", "instagram", "facebook"]
ReleaseStatusId = Literal["draft", "scheduled", "uploading", "published", "failed", "cancelled"]
TodoPriorityId = Literal["low", "medium", "high"]


# ---------------------------------------------------------------------------
# Existing Direct Publish DTOs (kept 100% backward-compatible for Board)
# ---------------------------------------------------------------------------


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


# ---------------------------------------------------------------------------
# Platform-specific metadata (YouTube vs Instagram vs Facebook)
# ---------------------------------------------------------------------------


class YouTubeMeta(BaseModel):
    title: str = Field(default="", max_length=100)
    description: str = Field(default="", max_length=5000)
    tags: list[str] = Field(default_factory=list, max_length=15)  # meta tags (no '#')
    category_id: str = Field(default="1", max_length=8)  # 1 = Film & Animation
    privacy_status: Literal["public", "unlisted", "private"] = "public"
    made_for_kids: bool = False
    is_short: bool = True
    thumbnail_url: str | None = Field(default=None, max_length=1024)


class InstagramMeta(BaseModel):
    caption: str = Field(default="", max_length=2200)
    hashtags: list[str] = Field(default_factory=list, max_length=30)  # with or without '#'
    share_to_feed: bool = True
    cover_url: str | None = Field(default=None, max_length=1024)
    location_tag: str | None = Field(default=None, max_length=120)


class FacebookMeta(BaseModel):
    title: str = Field(default="", max_length=100)
    description: str = Field(default="", max_length=2200)
    hashtags: list[str] = Field(default_factory=list, max_length=15)


class GeneratedPlatformMetaResponse(BaseModel):
    youtube: YouTubeMeta
    instagram: InstagramMeta
    facebook: FacebookMeta


class GeneratePlatformMetaRequest(BaseModel):
    story_id: uuid.UUID
    episode_number: int = Field(default=1, ge=1, le=50)


# ---------------------------------------------------------------------------
# Multi-Account Manager DTOs (unlimited accounts per platform; secrets masked!)
# ---------------------------------------------------------------------------


class SocialAccountCreate(BaseModel):
    platform: SocialChannelId
    label: str = Field(..., min_length=1, max_length=120)
    handle: str = Field(default="", max_length=120)
    use_env_defaults: bool = False
    is_active: bool = True
    # Optional per-account creds (server-only JSONB, never echoed back).
    credentials: dict[str, str] | None = None


class SocialAccountUpdate(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=120)
    handle: str | None = Field(default=None, max_length=120)
    use_env_defaults: bool | None = None
    is_active: bool | None = None
    credentials: dict[str, str] | None = None


class SocialAccountResponse(BaseModel):
    id: uuid.UUID
    platform: SocialChannelId
    label: str
    handle: str
    use_env_defaults: bool
    is_active: bool
    has_credentials: bool
    credential_mode: Literal["account_tokens", "env_defaults", "missing"]
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Scheduled Releases & Calendar DTOs
# ---------------------------------------------------------------------------


class ReleaseItemCreate(BaseModel):
    story_id: uuid.UUID | None = None
    episode_number: int = Field(default=1, ge=1, le=50)
    account_id: uuid.UUID | None = None
    platform: SocialChannelId
    video_url: str | None = Field(default=None, max_length=1024)
    thumbnail_url: str | None = Field(default=None, max_length=1024)
    platform_meta: dict[str, Any] = Field(default_factory=dict)
    scheduled_at: datetime
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    status: Literal["draft", "scheduled"] = "scheduled"


class ReleaseBatchScheduleRequest(BaseModel):
    """Schedule 1..N episodes across ANY number of accounts with auto-spacing."""

    story_id: uuid.UUID
    episodes: list[int] = Field(..., min_length=1, max_length=20)
    account_ids: list[uuid.UUID] = Field(default_factory=list)
    platforms: list[SocialChannelId] = Field(default_factory=list)
    video_url: str | None = Field(default=None, max_length=1024)
    thumbnail_url: str | None = Field(default=None, max_length=1024)
    start_at: datetime
    interval_days: int = Field(default=7, ge=0, le=30)
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    youtube_meta: YouTubeMeta | None = None
    instagram_meta: InstagramMeta | None = None
    facebook_meta: FacebookMeta | None = None
    status: Literal["draft", "scheduled"] = "scheduled"


class ReleaseItemUpdate(BaseModel):
    account_id: uuid.UUID | None = None
    video_url: str | None = Field(default=None, max_length=1024)
    thumbnail_url: str | None = Field(default=None, max_length=1024)
    platform_meta: dict[str, Any] | None = None
    scheduled_at: datetime | None = None
    timezone: str | None = Field(default=None, max_length=64)
    status: ReleaseStatusId | None = None


class ReleaseItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    story_id: uuid.UUID | None = None
    account_id: uuid.UUID | None = None
    episode_number: int
    platform: SocialChannelId
    status: ReleaseStatusId
    video_url: str | None = None
    thumbnail_url: str | None = None
    platform_meta: dict[str, Any] | None = None
    scheduled_at: datetime
    timezone: str
    published_at: datetime | None = None
    external_post_id: str | None = None
    external_post_url: str | None = None
    error_message: str | None = None
    metrics: dict[str, Any] | None = None
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Release To-Do Checklist DTOs
# ---------------------------------------------------------------------------


class ReleaseTodoCreate(BaseModel):
    story_id: uuid.UUID | None = None
    title: str = Field(..., min_length=1, max_length=200)
    notes: str | None = Field(default=None, max_length=1000)
    due_date: str | None = Field(default=None, max_length=16)  # YYYY-MM-DD
    priority: TodoPriorityId = "medium"


class ReleaseTodoUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    notes: str | None = Field(default=None, max_length=1000)
    due_date: str | None = Field(default=None, max_length=16)
    priority: TodoPriorityId | None = None
    completed: bool | None = None


class ReleaseTodoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    story_id: uuid.UUID | None = None
    title: str
    notes: str | None = None
    due_date: str | None = None
    priority: TodoPriorityId
    completed: bool
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Analytics Dashboard DTOs
# ---------------------------------------------------------------------------


class DailyReleasePoint(BaseModel):
    date: str  # YYYY-MM-DD
    label: str  # e.g. "Mon 02"
    scheduled: int = 0
    published: int = 0
    failed: int = 0
    todos_due: int = 0


class PlatformAnalyticsItem(BaseModel):
    platform: SocialChannelId
    accounts: int = 0
    scheduled: int = 0
    published: int = 0
    failed: int = 0
    views: int = 0
    likes: int = 0
    comments: int = 0


class ReleaseAnalyticsResponse(BaseModel):
    total_releases: int = 0
    scheduled_count: int = 0
    published_count: int = 0
    failed_count: int = 0
    draft_count: int = 0
    accounts_count: int = 0
    open_todos: int = 0
    completed_todos: int = 0
    total_views: int = 0
    total_likes: int = 0
    total_comments: int = 0
    daily_progress: list[DailyReleasePoint] = Field(default_factory=list)
    by_platform: list[PlatformAnalyticsItem] = Field(default_factory=list)


class CronPublishResult(BaseModel):
    processed: int = 0
    published: int = 0
    failed: int = 0
    results: list[dict[str, Any]] = Field(default_factory=list)
