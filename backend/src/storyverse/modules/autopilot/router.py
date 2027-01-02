"""FastAPI routes for Voice-to-Board Autopilot pipeline."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.core.auth import CurrentUser
from storyverse.core.rate_limit import rate_limit
from storyverse.db.session import get_db
from storyverse.integrations.audio import AudioProvider, get_audio_provider
from storyverse.integrations.image import ImageProvider, get_image_provider
from storyverse.integrations.llm.base import LLMProvider
from storyverse.integrations.llm.litellm_client import get_llm_provider
from storyverse.integrations.sfx import SFXProvider, get_sfx_provider
from storyverse.integrations.storage import MediaStorage, get_media_storage
from storyverse.integrations.video import VideoProvider, get_video_provider
from storyverse.modules.autopilot import service
from storyverse.modules.autopilot.schemas import (
    AutopilotNextEpisodeResponse,
    AutopilotParseRequest,
    AutopilotParseResponse,
    AutopilotRetryRequest,
    AutopilotStartRequest,
    AutopilotStartResponse,
    AutopilotStatusResponse,
    AutopilotStepRequest,
    AutopilotStepResponse,
    AutopilotTranscribeResponse,
)
from storyverse.modules.stories import service as stories_service

router = APIRouter(tags=["Autopilot"])


@router.post(
    "/autopilot/transcribe",
    response_model=AutopilotTranscribeResponse,
    dependencies=[Depends(rate_limit(scope="autopilot_transcribe", max_requests=15, window_seconds=60))],
)
async def transcribe_voice_endpoint(
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    file: Annotated[UploadFile, File(...)],
    language_code: Annotated[str, Form()] = "unknown",
) -> AutopilotTranscribeResponse:
    """Transcribe a spoken prompt (Hindi, English, Hinglish, Gujarati) via Sarvam AI STT."""
    await service.assert_guest_autopilot_quota(db, user)
    audio_bytes = await file.read()
    return await service.transcribe_audio_with_sarvam(
        audio_bytes=audio_bytes,
        filename=file.filename or "voice-prompt.webm",
        content_type=file.content_type or "audio/webm",
        language_code=language_code,
    )


@router.post("/autopilot/parse", response_model=AutopilotParseResponse)
async def parse_voice_prompt_endpoint(
    payload: AutopilotParseRequest,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> AutopilotParseResponse:
    """Two-pass parse: strict user-slot JSON extraction + LLM-as-Judge fill for gaps."""
    await service.assert_guest_autopilot_quota(db, user)
    return await service.parse_voice_prompt(llm, transcript=payload.transcript)


@router.post(
    "/autopilot/start",
    response_model=AutopilotStartResponse,
    dependencies=[Depends(rate_limit(scope="autopilot_start", max_requests=10, window_seconds=60))],
)
async def start_autopilot_endpoint(
    payload: AutopilotStartRequest,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> AutopilotStartResponse:
    """Parse spoken transcript, lock user choices, fill gaps with Judge, and create Story."""
    return await service.start_autopilot(
        db,
        llm=llm,
        user=user,
        payload=payload,
    )


@router.get("/stories/{story_id}/autopilot/status", response_model=AutopilotStatusResponse)
async def get_autopilot_status_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AutopilotStatusResponse:
    """Return current autopilot stage states and next runnable stages."""
    story = await stories_service.get_story(db, story_id, owner_id=user.sub)
    plan = story.autopilot_plan
    return AutopilotStatusResponse(
        story_id=story.id,
        autopilot_plan=plan,
        next_stages=service.pick_next_eligible_stages(plan or {}),
    )


@router.post("/stories/{story_id}/autopilot/step", response_model=AutopilotStepResponse)
async def run_autopilot_step_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    audio_provider: Annotated[AudioProvider, Depends(get_audio_provider)],
    sfx_provider: Annotated[SFXProvider, Depends(get_sfx_provider)],
    video_provider: Annotated[VideoProvider, Depends(get_video_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    payload: AutopilotStepRequest | None = None,
) -> AutopilotStepResponse:
    """Execute one bounded autopilot stage (safe inside Vercel's 60s limit)."""
    req = payload or AutopilotStepRequest()
    return await service.run_autopilot_step(
        db,
        story_id=story_id,
        owner_id=user.sub,
        owner_email=user.email,
        llm=llm,
        image_provider=image_provider,
        audio_provider=audio_provider,
        sfx_provider=sfx_provider,
        video_provider=video_provider,
        storage=storage,
        requested_stage=req.stage,
        episode_number=req.episode_number,
    )


@router.post("/stories/{story_id}/autopilot/retry", response_model=AutopilotStatusResponse)
async def retry_autopilot_stage_endpoint(
    story_id: uuid.UUID,
    payload: AutopilotRetryRequest,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AutopilotStatusResponse:
    """Reset a failed autopilot stage back to pending so the Board runner retries it."""
    plan = await service.retry_autopilot_stage(
        db,
        story_id=story_id,
        owner_id=user.sub,
        stage=payload.stage,
    )
    return AutopilotStatusResponse(
        story_id=story_id,
        autopilot_plan=plan,
        next_stages=service.pick_next_eligible_stages(plan),
    )


@router.post(
    "/stories/{story_id}/autopilot/next-episode",
    response_model=AutopilotNextEpisodeResponse,
)
async def autopilot_next_episode_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AutopilotNextEpisodeResponse:
    """Approve the current episode and trigger autopilot generation for the next episode."""
    return await service.advance_to_next_episode(
        db,
        story_id=story_id,
        owner_id=user.sub,
    )
