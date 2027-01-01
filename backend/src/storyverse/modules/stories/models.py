"""Story Creation ORM models."""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING, Any

from sqlalchemy import CheckConstraint, DateTime, Float, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from storyverse.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, str_enum

if TYPE_CHECKING:
    from storyverse.modules.characters.models import Character
    from storyverse.modules.jobs.models import GenerationJob
    from storyverse.modules.productions.models import Production
    from storyverse.modules.scripts.models import Episode


class Genre(StrEnum):
    FANTASY = "fantasy"
    SCIFI = "scifi"
    INFORMATIONAL = "informational"
    EDUCATIONAL = "educational"
    PROMOTIONAL = "promotional"
    ACTION = "action"
    ADVENTURE = "adventure"
    ROMANCE = "romance"
    COMEDY = "comedy"
    ROMCOM = "romcom"
    HORROR = "horror"
    MYSTERY = "mystery"
    THRILLER = "thriller"
    DRAMA = "drama"
    HISTORICAL = "historical"


class StoryFormat(StrEnum):
    SINGLE = "single"
    EPISODIC = "episodic"


class MediaMode(StrEnum):
    VOICE = "voice"
    VIDEO = "video"


class StoryStatus(StrEnum):
    DRAFT = "draft"
    OUTLINE_PENDING_APPROVAL = "outline_pending_approval"
    OUTLINE_APPROVED = "outline_approved"
    SCRIPT_PENDING_APPROVAL = "script_pending_approval"
    SCRIPT_APPROVED = "script_approved"
    IN_PRODUCTION = "in_production"
    COMPLETED = "completed"


class Story(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "stories"
    __table_args__ = (
        CheckConstraint("episode_count >= 1", name="ck_stories_episode_count_pos"),
        CheckConstraint(
            "target_duration_seconds > 0", name="ck_stories_target_duration_pos"
        ),
    )

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    owner_id: Mapped[str | None] = mapped_column(String(128), index=True)
    owner_email: Mapped[str | None] = mapped_column(String(320), index=True)
    seed_keyword: Mapped[str | None] = mapped_column(String(120))
    user_prompt: Mapped[str | None] = mapped_column(Text)
    enhanced_prompt: Mapped[str | None] = mapped_column(Text)

    genre: Mapped[Genre] = mapped_column(str_enum(Genre), nullable=False, index=True)
    format: Mapped[StoryFormat] = mapped_column(
        str_enum(StoryFormat), default=StoryFormat.SINGLE, nullable=False
    )
    media_mode: Mapped[MediaMode] = mapped_column(
        str_enum(MediaMode, length=16),
        default=MediaMode.VOICE,
        server_default="voice",
        nullable=False,
    )
    episode_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    # Optional UI preset label (e.g. "1-3 mins", "3-5 mins", "custom").
    duration_preset: Mapped[str | None] = mapped_column(String(32))
    target_duration_seconds: Mapped[int] = mapped_column(
        Integer, default=180, nullable=False
    )
    language: Mapped[str] = mapped_column(
        String(32), default="English", server_default="English", nullable=False
    )

    # Script Studio: Outline
    synopsis: Mapped[str | None] = mapped_column(Text)
    main_plots: Mapped[list[str] | None] = mapped_column(JSONB)
    sub_plots: Mapped[list[str] | None] = mapped_column(JSONB)
    character_arcs: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB)
    episode_plans: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB)
    outline_approved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    # Generated media assets (Cloudflare / Gemini images + Deepgram / Gemini audio)
    thumbnail_url: Mapped[str | None] = mapped_column(String(1024))
    thumbnail_prompt: Mapped[str | None] = mapped_column(Text)
    audio_url: Mapped[str | None] = mapped_column(String(1024))
    audio_duration_seconds: Mapped[float | None] = mapped_column(Float)
    audio_voice: Mapped[str | None] = mapped_column(String(128))
    audio_timeline: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB)
    comic_reel_plan: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    video_reel_plan: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    autopilot_plan: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    video_url: Mapped[str | None] = mapped_column(String(1024))

    status: Mapped[StoryStatus] = mapped_column(
        str_enum(StoryStatus), default=StoryStatus.DRAFT, nullable=False, index=True
    )

    episodes: Mapped[list[Episode]] = relationship(
        back_populates="story",
        cascade="all, delete-orphan",
        order_by="Episode.episode_number",
    )
    characters: Mapped[list[Character]] = relationship(back_populates="story")
    productions: Mapped[list[Production]] = relationship(
        back_populates="story",
        cascade="all, delete-orphan",
    )
    jobs: Mapped[list[GenerationJob]] = relationship(
        back_populates="story",
        cascade="all, delete-orphan",
    )
