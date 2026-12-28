"""FastAPI routes for per-user Character Vault CRUD."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.core.auth import CurrentUser
from storyverse.db.session import get_db
from storyverse.modules.characters import service
from storyverse.modules.characters.schemas import (
    CharacterCreate,
    CharacterResponse,
    CharacterUpdate,
)

router = APIRouter(prefix="/characters", tags=["Characters"])


@router.get("", response_model=list[CharacterResponse])
async def list_characters_endpoint(
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    story_id: Annotated[uuid.UUID | None, Query()] = None,
) -> list[CharacterResponse]:
    rows = await service.list_characters(
        db,
        owner_id=user.sub,
        story_id=story_id,
    )
    return [CharacterResponse.model_validate(row) for row in rows]


@router.post("", response_model=CharacterResponse, status_code=status.HTTP_201_CREATED)
async def create_character_endpoint(
    payload: CharacterCreate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CharacterResponse:
    row = await service.create_character(
        db,
        payload,
        owner_id=user.sub,
        owner_email=user.email,
    )
    return CharacterResponse.model_validate(row)


@router.patch("/{character_id}", response_model=CharacterResponse)
async def update_character_endpoint(
    character_id: uuid.UUID,
    payload: CharacterUpdate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CharacterResponse:
    row = await service.update_character(
        db,
        character_id,
        payload,
        owner_id=user.sub,
    )
    return CharacterResponse.model_validate(row)


@router.delete("/{character_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_character_endpoint(
    character_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    await service.delete_character(db, character_id, owner_id=user.sub)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
