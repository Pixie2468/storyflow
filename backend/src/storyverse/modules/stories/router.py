"""FastAPI routes for Story Creation (scoped by owner_id for Google & Guest users)."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.core.auth import CurrentUser
from storyverse.core.pagination import PaginatedResponse
from storyverse.core.rate_limit import rate_limit
from storyverse.db.session import get_db
from storyverse.integrations.llm.base import LLMProvider
from storyverse.integrations.llm.litellm_client import get_llm_provider
from storyverse.modules.stories import service
from storyverse.modules.stories.models import Genre, StoryStatus
from storyverse.modules.stories.schemas import (
    PromptEnhanceRequest,
    PromptEnhanceResponse,
    StoryCreate,
    StoryIdeaRequest,
    StoryIdeaResponse,
    StoryPromptEnhanceRequest,
    StoryResponse,
    StorySummaryResponse,
    StoryUpdate,
)

router = APIRouter(prefix="/stories", tags=["Stories"])


@router.post(
    "/ideas/generate",
    response_model=StoryIdeaResponse,
    dependencies=[Depends(rate_limit(scope="stories_ideas", max_requests=15, window_seconds=60))],
)
async def generate_story_idea_endpoint(
    payload: StoryIdeaRequest,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> StoryIdeaResponse:
    """Generate a story premise from a seed keyword."""
    await service.assert_guest_job_quota(db, user)
    return await service.generate_idea(
        db,
        llm,
        payload,
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.post(
    "/prompt/enhance",
    response_model=PromptEnhanceResponse,
    dependencies=[Depends(rate_limit(scope="stories_enhance", max_requests=20, window_seconds=60))],
)
async def enhance_prompt_endpoint(
    payload: PromptEnhanceRequest,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> PromptEnhanceResponse:
    """Enhance a rough story prompt before saving a story."""
    await service.assert_guest_job_quota(db, user)
    return await service.enhance_prompt(
        db,
        llm,
        payload,
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.post("", response_model=StoryResponse, status_code=status.HTTP_201_CREATED)
async def create_story_endpoint(
    payload: StoryCreate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> StoryResponse:
    """Create a new story project owned by the signed-in Google or Guest user."""
    story = await service.create_story(
        db,
        payload,
        owner_id=user.sub,
        owner_email=user.email,
        is_anonymous=user.is_anonymous,
    )
    return StoryResponse.model_validate(story)


@router.get("", response_model=PaginatedResponse[StorySummaryResponse])
async def list_stories_endpoint(
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
    genre: Genre | None = None,
    status_filter: Annotated[StoryStatus | None, Query(alias="status")] = None,
    q: str | None = None,
) -> PaginatedResponse[StorySummaryResponse]:
    """List story projects belonging to the signed-in user or guest session."""
    rows, total = await service.list_stories(
        db,
        page=page,
        page_size=page_size,
        genre=genre,
        status=status_filter,
        query=q,
        owner_id=user.sub,
    )
    return PaginatedResponse.create(
        items=[StorySummaryResponse.model_validate(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{story_id}", response_model=StoryResponse)
async def get_story_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> StoryResponse:
    """Retrieve a single story owned by the signed-in user or guest session."""
    story = await service.get_story(db, story_id, owner_id=user.sub)
    return StoryResponse.model_validate(story)


@router.patch("/{story_id}", response_model=StoryResponse)
async def update_story_endpoint(
    story_id: uuid.UUID,
    payload: StoryUpdate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> StoryResponse:
    """Update story brief fields."""
    story = await service.update_story(db, story_id, payload, owner_id=user.sub)
    return StoryResponse.model_validate(story)


@router.delete("/{story_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_story_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Delete a story project owned by the signed-in user or guest session."""
    await service.delete_story(db, story_id, owner_id=user.sub)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{story_id}/enhance-prompt", response_model=PromptEnhanceResponse)
async def enhance_story_prompt_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
    payload: StoryPromptEnhanceRequest | None = None,
) -> PromptEnhanceResponse:
    """Enhance and persist the enhanced prompt for an existing story."""
    await service.assert_guest_job_quota(db, user)
    override_prompt = payload.prompt if payload else None
    return await service.enhance_story_prompt(
        db,
        llm,
        story_id,
        override_prompt=override_prompt,
        owner_id=user.sub,
        owner_email=user.email,
    )
