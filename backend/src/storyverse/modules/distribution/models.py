"""Distribution Centre ORM models (preserved from initial schema)."""

from __future__ import annotations

import uuid
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from storyverse.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, str_enum

if TYPE_CHECKING:
    from storyverse.modules.productions.models import Production


class SocialPlatform(StrEnum):
    YOUTUBE = "youtube"
    INSTAGRAM = "instagram"
    FACEBOOK = "facebook"


class PublishStatus(StrEnum):
    DRAFT = "draft"
    SCHEDULED = "scheduled"
    UPLOADING = "uploading"
    PUBLISHED = "published"
    FAILED = "failed"
    CANCELLED = "cancelled"


class TodoPriority(StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class Publication(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "publications"
    __table_args__ = (
        Index("ix_publications_status_scheduled_at", "status", "scheduled_at"),
    )

    production_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("productions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    platform: Mapped[SocialPlatform] = mapped_column(
        str_enum(SocialPlatform), nullable=False
    )
    status: Mapped[PublishStatus] = mapped_column(
        str_enum(PublishStatus), default=PublishStatus.DRAFT, nullable=False
    )

    title: Mapped[str | None] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list[str] | None] = mapped_column(JSONB)

    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    timezone: Mapped[str | None] = mapped_column(String(64))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    external_post_id: Mapped[str | None] = mapped_column(String(255))
    external_post_url: Mapped[str | None] = mapped_column(String(1024))
    error_message: Mapped[str | None] = mapped_column(Text)

    production: Mapped[Production] = relationship(back_populates="publications")


class SocialAccount(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Per-user connected social publishing account (supports unlimited accounts per platform)."""

    __tablename__ = "social_accounts"
    __table_args__ = (Index("ix_social_accounts_owner_platform", "owner_id", "platform"),)

    owner_id: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    owner_email: Mapped[str | None] = mapped_column(String(320))
    platform: Mapped[SocialPlatform] = mapped_column(
        str_enum(SocialPlatform), nullable=False
    )
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    handle: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    # Server-only secret JSON (never serialized back in API responses).
    credentials: Mapped[dict | None] = mapped_column(JSONB)
    use_env_defaults: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true", nullable=False
    )


class ReleaseItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Scheduled or published episode drop with platform-specific metadata & live metrics."""

    __tablename__ = "release_items"
    __table_args__ = (
        Index("ix_release_items_owner_scheduled", "owner_id", "scheduled_at"),
        Index("ix_release_items_status_scheduled", "status", "scheduled_at"),
    )

    owner_id: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    owner_email: Mapped[str | None] = mapped_column(String(320))
    story_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("stories.id", ondelete="SET NULL"), index=True
    )
    account_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("social_accounts.id", ondelete="SET NULL"), index=True
    )
    episode_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    platform: Mapped[SocialPlatform] = mapped_column(
        str_enum(SocialPlatform), nullable=False
    )
    status: Mapped[PublishStatus] = mapped_column(
        str_enum(PublishStatus), default=PublishStatus.SCHEDULED, nullable=False
    )

    video_url: Mapped[str | None] = mapped_column(String(1024))
    thumbnail_url: Mapped[str | None] = mapped_column(String(1024))
    # Platform-specific payload (YT title/description/tags/category/privacy/made_for_kids/is_short;
    # IG caption/hashtags/share_to_feed/cover_url; FB title/description/hashtags).
    platform_meta: Mapped[dict | None] = mapped_column(JSONB)

    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata", nullable=False)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    external_post_id: Mapped[str | None] = mapped_column(String(255))
    external_post_url: Mapped[str | None] = mapped_column(String(1024))
    error_message: Mapped[str | None] = mapped_column(Text)
    # Live synced engagement metrics: { views, likes, comments, shares, synced_at }
    metrics: Mapped[dict | None] = mapped_column(JSONB)


class ReleaseTodo(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Creator release checklist / calendar task."""

    __tablename__ = "release_todos"
    __table_args__ = (Index("ix_release_todos_owner_due", "owner_id", "due_date"),)

    owner_id: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    story_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("stories.id", ondelete="SET NULL"), index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text)
    due_date: Mapped[str | None] = mapped_column(String(16))  # YYYY-MM-DD
    priority: Mapped[TodoPriority] = mapped_column(
        str_enum(TodoPriority, length=16),
        default=TodoPriority.MEDIUM,
        server_default="medium",
        nullable=False,
    )
    completed: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
