"""Pydantic schemas for Voice-to-Board Autopilot extraction, judging, and orchestration."""

from __future__ import annotations

import uuid
from typing import Any, Literal

from pydantic import BaseModel, Field

SocialPlatform = Literal["youtube", "instagram", "facebook"]
AutopilotVisualStyle = Literal[
    "3d_animation",
    "2d_cartoon",
    "2d_anime",
    "comic_explainer",
    "real_person",
]
AutopilotAspectRatio = Literal["9:16", "16:9", "1:1"]
AutopilotLanguage = Literal["English", "Hindi", "Gujarati"]
AutopilotStageName = Literal[
    "enhance_prompt",
    "outline",
    "scripts",
    "metadata",
    "thumbnail",
    "characters",
    "audio",
    "submit_video",
]
AutopilotStageStatus = Literal["pending", "running", "completed", "skipped", "failed"]
AutopilotRunStatus = Literal[
    "running",
    "generating_clips",
    "ready_for_review",
    "failed",
]

ALL_STAGE_NAMES: tuple[AutopilotStageName, ...] = (
    "enhance_prompt",
    "outline",
    "scripts",
    "metadata",
    "thumbnail",
    "characters",
    "audio",
    "submit_video",
)

SUPPORTED_LANGUAGES: tuple[str, ...] = ("English", "Hindi", "Gujarati")
SUPPORTED_VISUAL_STYLES: tuple[str, ...] = (
    "3d_animation",
    "2d_cartoon",
    "2d_anime",
    "comic_explainer",
    "real_person",
)
SUPPORTED_ASPECT_RATIOS: tuple[str, ...] = ("9:16", "16:9", "1:1")
SUPPORTED_PLATFORMS: tuple[str, ...] = ("youtube", "instagram", "facebook")


class RawSpokenSlots(BaseModel):
    """Pass 1 strict extraction output: ONLY explicitly spoken fields; unmentioned = null."""

    topic: str | None = Field(default=None, max_length=2500)
    title: str | None = Field(default=None, max_length=200)
    genre: str | None = Field(default=None, max_length=64)
    format: Literal["single", "episodic"] | None = None
    episode_count: int | None = Field(default=None, ge=1, le=5)
    duration_preset: str | None = Field(default=None, max_length=32)
    target_duration_seconds: int | None = Field(default=None, gt=0, le=3600)
    language: str | None = Field(default=None, max_length=32)
    visual_style: str | None = Field(default=None, max_length=64)
    aspect_ratio: str | None = Field(default=None, max_length=16)
    voice_mode: Literal["multi_voice", "narrator"] | None = None
    include_sfx: bool | None = None
    include_follow_cta: bool | None = None
    target_platforms: list[str] | None = None


class JudgedSlotsOutput(BaseModel):
    """Pass 2 LLM-as-Judge output: fills ONLY missing fields + 1-line reasons."""

    title: str | None = Field(default=None, max_length=200)
    genre: str | None = Field(default=None, max_length=64)
    format: Literal["single", "episodic"] | None = None
    episode_count: int | None = Field(default=None, ge=1, le=5)
    duration_preset: str | None = Field(default=None, max_length=32)
    target_duration_seconds: int | None = Field(default=None, gt=0, le=3600)
    language: str | None = Field(default=None, max_length=32)
    visual_style: str | None = Field(default=None, max_length=64)
    aspect_ratio: str | None = Field(default=None, max_length=16)
    voice_mode: Literal["multi_voice", "narrator"] | None = None
    include_sfx: bool | None = None
    include_follow_cta: bool | None = None
    target_platforms: list[str] | None = None
    reasons: dict[str, str] = Field(default_factory=dict)


class FieldSource(BaseModel):
    """Tracks whether each resolved decision came from the user or LLM judge."""

    source: Literal["user", "judge", "default"]
    value: Any
    reason: str | None = None


class ResolvedSlots(BaseModel):
    """Concrete, validated, cross-field-clamped configuration fed into StoryVerse."""

    topic: str = Field(min_length=2, max_length=2500)
    title: str = Field(min_length=2, max_length=200)
    genre: str
    format: Literal["single", "episodic"]
    episode_count: int = Field(ge=1, le=5)
    duration_preset: str
    target_duration_seconds: int = Field(gt=0, le=3600)
    language: AutopilotLanguage
    visual_style: AutopilotVisualStyle
    aspect_ratio: AutopilotAspectRatio
    voice_mode: Literal["multi_voice", "narrator"] = "multi_voice"
    include_sfx: bool = True
    include_follow_cta: bool = False
    target_platforms: list[SocialPlatform] = Field(default_factory=list)


class GeneratedSocialMetadata(BaseModel):
    """LLM-generated publishing pack for YouTube, Instagram Reels, and Facebook."""

    title: str = Field(min_length=2, max_length=100)
    description: str = Field(min_length=10, max_length=2200)
    tags: list[str] = Field(default_factory=list, max_length=12)
    hook_caption: str = Field(default="", max_length=220)
    thumbnail_prompt: str = Field(min_length=15, max_length=1200)


# ---------------------------------------------------------------------------
# API Request / Response DTOs
# ---------------------------------------------------------------------------


class AutopilotTranscribeResponse(BaseModel):
    transcript: str
    language_code: str | None = None
    provider: str = "sarvam"
    model: str = "saaras:v4"


class AutopilotParseRequest(BaseModel):
    transcript: str = Field(min_length=3, max_length=4000)


class AutopilotParseResponse(BaseModel):
    transcript: str
    user_slots: dict[str, Any]
    resolved_slots: ResolvedSlots
    field_sources: dict[str, FieldSource]


class AutopilotStartRequest(BaseModel):
    transcript: str = Field(min_length=3, max_length=4000)
    overrides: RawSpokenSlots | None = None
    auto_schedule: bool = False


class AutopilotStartResponse(BaseModel):
    story_id: uuid.UUID
    autopilot_plan: dict[str, Any]
    resolved_slots: ResolvedSlots
    field_sources: dict[str, FieldSource]


class AutopilotStepRequest(BaseModel):
    stage: AutopilotStageName | None = None
    episode_number: int | None = Field(default=None, ge=1, le=5)


class AutopilotStepResponse(BaseModel):
    story_id: uuid.UUID
    executed_stage: AutopilotStageName | None = None
    stage_status: AutopilotStageStatus | None = None
    autopilot_plan: dict[str, Any]
    next_stages: list[AutopilotStageName] = Field(default_factory=list)
    message: str = ""
    error: str | None = None


class AutopilotRetryRequest(BaseModel):
    stage: AutopilotStageName


class AutopilotStatusResponse(BaseModel):
    story_id: uuid.UUID
    autopilot_plan: dict[str, Any] | None = None
    next_stages: list[AutopilotStageName] = Field(default_factory=list)


class AutopilotNextEpisodeResponse(BaseModel):
    story_id: uuid.UUID
    active_episode: int
    total_episodes: int
    autopilot_plan: dict[str, Any]
    next_stages: list[AutopilotStageName] = Field(default_factory=list)
