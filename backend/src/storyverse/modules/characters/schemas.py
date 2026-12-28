"""Pydantic schemas for Character Vault API endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from storyverse.modules.characters.models import CharacterSource


class CharacterCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    story_id: uuid.UUID | None = None
    source: CharacterSource = CharacterSource.AI_GENERATED
    description: str | None = None
    image_url: str | None = None
    voice_id: str | None = None
    avatar_provider_ref: str | None = None
    attributes: dict[str, Any] | None = None


class CharacterUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    story_id: uuid.UUID | None = None
    source: CharacterSource | None = None
    description: str | None = None
    image_url: str | None = None
    voice_id: str | None = None
    avatar_provider_ref: str | None = None
    attributes: dict[str, Any] | None = None


class CharacterResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    story_id: uuid.UUID | None
    owner_id: str | None = None
    owner_email: str | None
    name: str
    source: CharacterSource
    description: str | None
    image_url: str | None
    voice_id: str | None
    avatar_provider_ref: str | None
    attributes: dict[str, Any] | None
    created_at: datetime
    updated_at: datetime
