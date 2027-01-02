"""Business logic for per-user Character Vault CRUD (scoped by owner_id)."""

from __future__ import annotations

import uuid

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.core.exceptions import NotFoundError
from storyverse.modules.characters.models import Character
from storyverse.modules.characters.schemas import CharacterCreate, CharacterUpdate


async def list_characters(
    db: AsyncSession,
    *,
    owner_id: str,
    story_id: uuid.UUID | None = None,
) -> list[Character]:
    """Return all characters belonging to the signed-in user (or guest)."""
    stmt = (
        select(Character)
        .where(Character.owner_id == owner_id)
        .order_by(Character.updated_at.desc())
    )
    if story_id is not None:
        # Include global reusable cast members (story_id IS NULL) in every story's roster.
        stmt = stmt.where(
            or_(Character.story_id == story_id, Character.story_id.is_(None))
        )
    return list((await db.execute(stmt)).scalars().all())


async def get_character(
    db: AsyncSession,
    character_id: uuid.UUID,
    *,
    owner_id: str,
) -> Character:
    stmt = select(Character).where(
        Character.id == character_id,
        Character.owner_id == owner_id,
    )
    character = (await db.execute(stmt)).scalar_one_or_none()
    if character is None:
        raise NotFoundError(f"Character '{character_id}' not found.")
    return character


async def create_character(
    db: AsyncSession,
    payload: CharacterCreate,
    *,
    owner_id: str,
    owner_email: str | None = None,
) -> Character:
    character = Character(
        owner_id=owner_id,
        owner_email=owner_email,
        story_id=payload.story_id,
        name=payload.name.strip(),
        source=payload.source,
        description=payload.description.strip() if payload.description else None,
        image_url=payload.image_url,
        voice_id=payload.voice_id,
        avatar_provider_ref=payload.avatar_provider_ref,
        attributes=payload.attributes,
    )
    db.add(character)
    await db.flush()
    await db.refresh(character)
    return character


async def update_character(
    db: AsyncSession,
    character_id: uuid.UUID,
    payload: CharacterUpdate,
    *,
    owner_id: str,
) -> Character:
    character = await get_character(db, character_id, owner_id=owner_id)
    updates = payload.model_dump(exclude_unset=True)
    for field_name, value in updates.items():
        if field_name in {"name", "description"} and isinstance(value, str):
            value = value.strip()
        setattr(character, field_name, value)
    await db.flush()
    await db.refresh(character)
    return character


async def delete_character(
    db: AsyncSession,
    character_id: uuid.UUID,
    *,
    owner_id: str,
) -> None:
    character = await get_character(db, character_id, owner_id=owner_id)
    await db.delete(character)
    await db.flush()
