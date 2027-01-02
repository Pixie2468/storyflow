"""FastAPI routes for image (Cloudflare/Gemini) and audio (Deepgram/Gemini) generation."""

from __future__ import annotations

import hmac
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.config import settings
from storyverse.core.auth import CurrentUser
from storyverse.core.exceptions import DomainValidationError, MediaConfigurationError
from storyverse.db.session import get_db
from storyverse.integrations.audio import AudioProvider, get_audio_provider
from storyverse.integrations.image import ImageProvider, get_image_provider
from storyverse.integrations.llm.base import LLMProvider
from storyverse.integrations.llm.litellm_client import get_llm_provider
from storyverse.integrations.sfx import SFXProvider, get_sfx_provider, is_ffmpeg_available
from storyverse.integrations.storage import MediaStorage, get_media_storage
from storyverse.integrations.video import VideoProvider, get_video_provider
from storyverse.modules.media import service
from storyverse.modules.media.comic_reel import convert_webm_to_mp4
from storyverse.modules.media.schemas import (
    AIVideoSubmitRequest,
    CharacterImageGenerateRequest,
    CharacterImageGenerateResponse,
    ComicReelGenerateRequest,
    ComicReelPanelRegenerateRequest,
    ComicReelPlanResponse,
    Director2DGenerateRequest,
    Director2DReelPlanResponse,
    Director2DShotDirectRequest,
    Director2DShotResponse,
    EpisodeAudioGenerateRequest,
    EpisodeAudioGenerateResponse,
    EpisodeSoundCueResponse,
    GPUWorkerStatusResponse,
    MediaConfigResponse,
    StoryAudioGenerateRequest,
    StoryAudioGenerateResponse,
    StoryCharactersImagesGenerateRequest,
    StoryCharactersImagesGenerateResponse,
    ThumbnailApproveResponse,
    ThumbnailGenerateRequest,
    ThumbnailGenerateResponse,
    VideoReelGenerateRequest,
    VideoReelPlanResponse,
    VideoReelShotRegenerateRequest,
    VideoRenderRequest,
    VideoRenderResponse,
    VoiceOptionResponse,
    WorkerClaimResponse,
    WorkerFailRequest,
    WorkerHeartbeatRequest,
    WorkerStitchCompleteUrlRequest,
)
from storyverse.modules.stories import service as stories_service

router = APIRouter(tags=["Media"])


def _verify_worker_secret(authorization: str | None = Header(default=None)) -> None:
    """Authenticate headless Kaggle/Colab workers & cron ticks using GPU_WORKER_SECRET."""
    expected = settings.gpu_worker_secret.strip()
    if not expected:
        raise HTTPException(
            status_code=503,
            detail="GPU_WORKER_SECRET is not configured on the backend.",
        )
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing worker Bearer token.")
    provided = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid worker Bearer token.")


@router.get("/media/config", response_model=MediaConfigResponse)
async def get_media_config_endpoint(
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    audio_provider: Annotated[AudioProvider, Depends(get_audio_provider)],
) -> MediaConfigResponse:
    """Inspect active image/audio/storage providers (without exposing secrets)."""
    return service.get_media_config_summary(
        image_provider=image_provider,
        audio_provider=audio_provider,
    )


@router.get("/media/voices", response_model=list[VoiceOptionResponse])
async def list_voices_endpoint(
    audio_provider: Annotated[AudioProvider, Depends(get_audio_provider)],
) -> list[VoiceOptionResponse]:
    """List selectable voices for the active TTS audio provider."""
    return [
        VoiceOptionResponse(
            id=v.id,
            label=v.label,
            gender=v.gender,
            style=v.style,
            provider=v.provider,
            language=v.language,
        )
        for v in audio_provider.list_voices()
    ]


@router.post(
    "/stories/{story_id}/thumbnail/generate",
    response_model=ThumbnailGenerateResponse,
)
async def generate_story_thumbnail_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    payload: ThumbnailGenerateRequest | None = None,
) -> ThumbnailGenerateResponse:
    """Generate a single cover thumbnail image for a story."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.generate_story_thumbnail(
        db,
        image_provider=image_provider,
        storage=storage,
        story_id=story_id,
        payload=payload or ThumbnailGenerateRequest(),
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.post(
    "/stories/{story_id}/thumbnail/approve",
    response_model=ThumbnailApproveResponse,
)
async def approve_story_thumbnail_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ThumbnailApproveResponse:
    """Approve the current story thumbnail and sync it across production records."""
    res = await service.approve_story_thumbnail(
        db,
        story_id=story_id,
        owner_id=user.sub,
    )
    return ThumbnailApproveResponse(**res)


@router.post(
    "/characters/{character_id}/image/generate",
    response_model=CharacterImageGenerateResponse,
)
async def generate_character_image_endpoint(
    character_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    payload: CharacterImageGenerateRequest | None = None,
) -> CharacterImageGenerateResponse:
    """Generate a portrait image for one character."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.generate_character_image(
        db,
        image_provider=image_provider,
        storage=storage,
        character_id=character_id,
        payload=payload or CharacterImageGenerateRequest(),
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.post(
    "/stories/{story_id}/characters/images/generate",
    response_model=StoryCharactersImagesGenerateResponse,
)
async def generate_all_story_character_images_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    payload: StoryCharactersImagesGenerateRequest | None = None,
) -> StoryCharactersImagesGenerateResponse:
    """Generate portrait images for all characters belonging to a story."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.generate_all_story_character_images(
        db,
        image_provider=image_provider,
        storage=storage,
        story_id=story_id,
        payload=payload or StoryCharactersImagesGenerateRequest(),
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.get(
    "/stories/{story_id}/sound-cues",
    response_model=list[EpisodeSoundCueResponse],
)
async def preview_story_sound_cues_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[EpisodeSoundCueResponse]:
    """Preview detected ambience beds & Foley SFX cues for a story's read-along script."""
    return await service.preview_story_sound_cues(
        db,
        story_id=story_id,
        owner_id=user.sub,
    )


@router.post(
    "/stories/{story_id}/audio/generate",
    response_model=StoryAudioGenerateResponse,
)
async def generate_story_audio_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    audio_provider: Annotated[AudioProvider, Depends(get_audio_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    sfx_provider: Annotated[SFXProvider, Depends(get_sfx_provider)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
    payload: StoryAudioGenerateRequest | None = None,
) -> StoryAudioGenerateResponse:
    """Generate full-story narration audio (MP3) with optional ambience & SFX."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.generate_story_audio(
        db,
        audio_provider=audio_provider,
        storage=storage,
        sfx_provider=sfx_provider,
        llm=llm,
        story_id=story_id,
        payload=payload or StoryAudioGenerateRequest(),
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.post(
    "/stories/{story_id}/episodes/{episode_number}/audio/generate",
    response_model=EpisodeAudioGenerateResponse,
)
async def generate_episode_audio_endpoint(
    story_id: uuid.UUID,
    episode_number: int,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    audio_provider: Annotated[AudioProvider, Depends(get_audio_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    sfx_provider: Annotated[SFXProvider, Depends(get_sfx_provider)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
    payload: EpisodeAudioGenerateRequest | None = None,
) -> EpisodeAudioGenerateResponse:
    """Generate narration audio (MP3) for a single episode with optional ambience & SFX."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.generate_episode_audio(
        db,
        audio_provider=audio_provider,
        storage=storage,
        sfx_provider=sfx_provider,
        llm=llm,
        story_id=story_id,
        episode_number=episode_number,
        payload=payload or EpisodeAudioGenerateRequest(),
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.post(
    "/stories/{story_id}/comic-reel/generate",
    response_model=ComicReelPlanResponse,
)
async def generate_comic_reel_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
    payload: ComicReelGenerateRequest | None = None,
) -> ComicReelPlanResponse:
    """Free Plan ($0): Generate comic reel blueprint + Cloudflare FLUX panel images."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.generate_comic_reel(
        db,
        image_provider=image_provider,
        storage=storage,
        llm=llm,
        story_id=story_id,
        payload=payload or ComicReelGenerateRequest(),
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.post(
    "/stories/{story_id}/comic-reel/panels/{panel_number}/regenerate",
    response_model=ComicReelPlanResponse,
)
async def regenerate_comic_reel_panel_endpoint(
    story_id: uuid.UUID,
    panel_number: int,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    payload: ComicReelPanelRegenerateRequest | None = None,
) -> ComicReelPlanResponse:
    """Regenerate a single comic reel panel image."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.regenerate_comic_reel_panel(
        db,
        image_provider=image_provider,
        storage=storage,
        story_id=story_id,
        panel_number=panel_number,
        payload=payload or ComicReelPanelRegenerateRequest(),
        owner_id=user.sub,
    )


@router.post(
    "/stories/{story_id}/director-2d/generate",
    response_model=Director2DReelPlanResponse,
)
async def generate_director_2d_reel_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    payload: Director2DGenerateRequest | None = None,
) -> Director2DReelPlanResponse:
    """Direct a story-matched, character-locked 2D webcomic Canvas film reel with artwork."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.generate_director_2d_reel(
        db,
        llm=llm,
        image_provider=image_provider,
        storage=storage,
        story_id=story_id,
        payload=payload or Director2DGenerateRequest(),
        owner_id=user.sub,
    )


@router.post(
    "/stories/{story_id}/director-2d/shots/{shot_number}/direct",
    response_model=Director2DShotResponse,
)
async def redirect_director_2d_shot_endpoint(
    story_id: uuid.UUID,
    shot_number: int,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    payload: Director2DShotDirectRequest,
) -> Director2DShotResponse:
    """Re-stage (and optionally redraw artwork for) a single 2D Canvas film shot."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.redirect_director_2d_shot(
        db,
        llm=llm,
        image_provider=image_provider,
        storage=storage,
        story_id=story_id,
        shot_number=shot_number,
        payload=payload,
        owner_id=user.sub,
    )


@router.post("/media/convert-mp4")
async def convert_webm_to_mp4_endpoint(
    request: Request,
    _user: CurrentUser,
) -> Response:
    """Transcode a browser-recorded WebM reel into H.264/AAC MP4 using ffmpeg."""
    if not is_ffmpeg_available():
        raise MediaConfigurationError(
            "MP4 conversion requires ffmpeg on the server. Download the WebM export directly instead."
        )
    body = await request.body()
    if not body:
        raise DomainValidationError("Empty video payload.")
    if len(body) > 120 * 1024 * 1024:
        raise DomainValidationError("Uploaded video exceeds 120 MB limit.")
    mp4_bytes = await convert_webm_to_mp4(body)
    return Response(
        content=mp4_bytes,
        media_type="video/mp4",
        headers={"Content-Disposition": 'attachment; filename="storyflow-reel.mp4"'},
    )


@router.post(
    "/stories/{story_id}/video-reel/generate",
    response_model=VideoReelPlanResponse,
)
async def generate_video_reel_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
    payload: VideoReelGenerateRequest | None = None,
) -> VideoReelPlanResponse:
    """Free Plan ($0): Generate synced consistent-character animated GIF shots from audio_timeline."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.generate_video_reel(
        db,
        image_provider=image_provider,
        storage=storage,
        llm=llm,
        story_id=story_id,
        payload=payload or VideoReelGenerateRequest(),
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.post(
    "/stories/{story_id}/video-reel/shots/{shot_number}/regenerate",
    response_model=VideoReelPlanResponse,
)
async def regenerate_video_reel_shot_endpoint(
    story_id: uuid.UUID,
    shot_number: int,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    payload: VideoReelShotRegenerateRequest | None = None,
) -> VideoReelPlanResponse:
    """Regenerate the animated GIF for a single shot."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.regenerate_video_reel_shot(
        db,
        image_provider=image_provider,
        storage=storage,
        story_id=story_id,
        shot_number=shot_number,
        payload=payload or VideoReelShotRegenerateRequest(),
        owner_id=user.sub,
    )


@router.post(
    "/stories/{story_id}/video/render",
    response_model=VideoRenderResponse,
)
async def render_story_video_mp4_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    payload: VideoRenderRequest | None = None,
) -> VideoRenderResponse:
    """Render full-bleed H.264/AAC MP4 from animated GIF shots + burned subtitles + exact audio."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.render_story_video_mp4(
        db,
        storage=storage,
        story_id=story_id,
        payload=payload or VideoRenderRequest(),
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.get("/stories/{story_id}/video/download")
async def download_story_video_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    shot_number: int | None = None,
) -> Response:
    """Proxy-stream final/partial MP4 (or a single clip) with Content-Disposition: attachment."""
    data, media_type, filename = await service.get_story_video_download(
        db,
        story_id=story_id,
        owner_id=user.sub,
        shot_number=shot_number,
    )
    return Response(
        content=data,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/media/gpu-worker/status", response_model=GPUWorkerStatusResponse)
async def get_gpu_worker_status_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    video_provider: Annotated[VideoProvider, Depends(get_video_provider)],
) -> GPUWorkerStatusResponse:
    """Check GPU worker health (reads persisted Postgres heartbeat across serverless instances)."""
    return await service.get_gpu_worker_status(video_provider=video_provider, db=db)


@router.post(
    "/stories/{story_id}/ai-video/submit",
    response_model=VideoReelPlanResponse,
)
async def submit_ai_video_shots_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    video_provider: Annotated[VideoProvider, Depends(get_video_provider)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
    payload: AIVideoSubmitRequest | None = None,
) -> VideoReelPlanResponse:
    """Free Plan: Submit real AI video clip jobs (LTX-Video / Wan2.1) to Kaggle/Colab GPU."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.submit_ai_video_shots(
        db,
        video_provider=video_provider,
        image_provider=image_provider,
        storage=storage,
        llm=llm,
        story_id=story_id,
        payload=payload or AIVideoSubmitRequest(),
        owner_id=user.sub,
        owner_email=user.email,
    )


@router.post(
    "/stories/{story_id}/ai-video/poll",
    response_model=VideoReelPlanResponse,
)
async def poll_ai_video_shots_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    video_provider: Annotated[VideoProvider, Depends(get_video_provider)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
) -> VideoReelPlanResponse:
    """Poll queued/running GPU video jobs and download completed MP4 clips."""
    return await service.poll_ai_video_shots(
        db,
        video_provider=video_provider,
        storage=storage,
        story_id=story_id,
        owner_id=user.sub,
    )


@router.post(
    "/stories/{story_id}/ai-video/shots/{shot_number}/regenerate",
    response_model=VideoReelPlanResponse,
)
async def regenerate_ai_video_shot_endpoint(
    story_id: uuid.UUID,
    shot_number: int,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    video_provider: Annotated[VideoProvider, Depends(get_video_provider)],
    style_bucket: str | None = None,
) -> VideoReelPlanResponse:
    """Re-submit a single shot on the story's SAME locked model inside its own lane (`2d` or `3d`)."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.regenerate_ai_video_shot(
        db,
        video_provider=video_provider,
        story_id=story_id,
        shot_number=shot_number,
        owner_id=user.sub,
        style_bucket=style_bucket,
    )


@router.post(
    "/stories/{story_id}/ai-video/resume",
    response_model=VideoReelPlanResponse,
)
async def resume_ai_video_shots_endpoint(
    story_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    video_provider: Annotated[VideoProvider, Depends(get_video_provider)],
    style_bucket: str | None = None,
) -> VideoReelPlanResponse:
    """Resume paused/failed shots on the EXACT SAME locked model inside its own lane (`2d` or `3d`)."""
    await stories_service.assert_guest_job_quota(db, user)
    return await service.resume_ai_video_shots(
        db,
        video_provider=video_provider,
        story_id=story_id,
        owner_id=user.sub,
        style_bucket=style_bucket,
    )


# ---------------------------------------------------------------------------
# Headless Kaggle / Colab Outbound Worker & Cron Routes (Bearer GPU_WORKER_SECRET)
# ---------------------------------------------------------------------------


@router.post("/media/worker/heartbeat")
async def worker_heartbeat_endpoint(
    payload: WorkerHeartbeatRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[None, Depends(_verify_worker_secret)],
) -> dict:
    """Record live heartbeat from an outbound-polling Kaggle/Colab GPU worker in Postgres."""
    return await service.record_worker_heartbeat(db, payload)


@router.post("/media/worker/claim", response_model=WorkerClaimResponse)
async def worker_claim_job_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    _: Annotated[None, Depends(_verify_worker_secret)],
    style_bucket: str = "all",
) -> WorkerClaimResponse:
    """Atomically claim the next pending headless GPU shot (`style_bucket`: all|2d|3d)."""
    return await service.claim_next_worker_shot(
        db,
        storage=storage,
        style_bucket=style_bucket,
    )


@router.post("/media/worker/stitch/claim", response_model=WorkerClaimResponse)
async def worker_claim_stitch_only_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    _: Annotated[None, Depends(_verify_worker_secret)],
    story_id: uuid.UUID | None = None,
) -> WorkerClaimResponse:
    """Claim ONLY a pending CPU ffmpeg stitch job (used by GitHub Actions offloader)."""
    return await service.claim_next_worker_shot(
        db,
        storage=storage,
        stitch_only=True,
        target_story_id=story_id,
    )


@router.post("/media/worker/jobs/{story_id}/shots/{shot_number}/complete")
async def worker_complete_job_endpoint(
    story_id: uuid.UUID,
    shot_number: int,
    file: Annotated[UploadFile, File(...)],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    _: Annotated[None, Depends(_verify_worker_secret)],
    style_bucket: str = "all",
) -> dict:
    """Upload a finished MP4 clip into the worker's own lane (`2d` or `3d`)."""
    mp4_bytes = await file.read()
    return await service.complete_worker_shot(
        db,
        storage=storage,
        story_id=story_id,
        shot_number=shot_number,
        mp4_bytes=mp4_bytes,
        style_bucket=style_bucket,
    )


@router.post("/media/worker/jobs/{story_id}/shots/{shot_number}/fail")
async def worker_fail_job_endpoint(
    story_id: uuid.UUID,
    shot_number: int,
    payload: WorkerFailRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[None, Depends(_verify_worker_secret)],
    style_bucket: str = "all",
) -> dict:
    """Report a failed shot inside the worker's own lane (`2d` or `3d`)."""
    return await service.fail_worker_shot(
        db,
        story_id=story_id,
        shot_number=shot_number,
        error_message=payload.error,
        style_bucket=style_bucket,
    )


@router.post("/media/worker/stitch/{story_id}/complete")
async def worker_complete_stitch_endpoint(
    story_id: uuid.UUID,
    file: Annotated[UploadFile, File(...)],
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    _: Annotated[None, Depends(_verify_worker_secret)],
) -> dict:
    """Upload the final ffmpeg-stitched MP4 from the headless Kaggle worker."""
    mp4_bytes = await file.read()
    return await service.complete_worker_stitch(
        db,
        storage=storage,
        story_id=story_id,
        mp4_bytes=mp4_bytes,
    )


@router.post("/media/worker/stitch/{story_id}/complete-url")
async def worker_complete_stitch_url_endpoint(
    story_id: uuid.UUID,
    payload: WorkerStitchCompleteUrlRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[None, Depends(_verify_worker_secret)],
) -> dict:
    """Finalize a stitch job after direct upload to Supabase Storage (bypasses Vercel 4.5MB limit)."""
    return await service.complete_worker_stitch_from_url(
        db,
        story_id=story_id,
        video_url=payload.video_url,
    )


@router.post("/media/worker/stitch/{story_id}/fail")
async def worker_fail_stitch_endpoint(
    story_id: uuid.UUID,
    payload: WorkerFailRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[None, Depends(_verify_worker_secret)],
) -> dict:
    """Report a failed remote stitch job (retries on Kaggle)."""
    return await service.fail_worker_stitch(
        db,
        story_id=story_id,
        error_message=payload.error,
    )


@router.post("/media/cron/advance-videos")
async def cron_advance_videos_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    storage: Annotated[MediaStorage, Depends(get_media_storage)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
    image_provider: Annotated[ImageProvider, Depends(get_image_provider)],
    audio_provider: Annotated[AudioProvider, Depends(get_audio_provider)],
    sfx_provider: Annotated[SFXProvider, Depends(get_sfx_provider)],
    video_provider: Annotated[VideoProvider, Depends(get_video_provider)],
    _: Annotated[None, Depends(_verify_worker_secret)],
) -> dict:
    """Advance active video queues and stale autopilot runs (safe for closed tabs)."""
    return await service.advance_all_active_video_plans(
        db,
        storage=storage,
        llm=llm,
        image_provider=image_provider,
        audio_provider=audio_provider,
        sfx_provider=sfx_provider,
        video_provider=video_provider,
    )
