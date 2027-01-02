"""Business logic for generating story thumbnails, character images, and full story audio."""

from __future__ import annotations

import asyncio
import os
import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal
import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.config import Settings, settings
from storyverse.core.exceptions import DomainValidationError
from storyverse.integrations.audio.base import AudioProvider, AudioSynthesisRequest
from storyverse.integrations.image.agnes import AgnesImageProvider, bytes_to_data_uri
from storyverse.integrations.image.base import ImageGenerationRequest, ImageGenerationResult, ImageProvider
from storyverse.integrations.image.cloudflare import CloudflareImageProvider
from storyverse.integrations.llm.base import LLMProvider
from storyverse.integrations.sfx import SFXProvider, is_ffmpeg_available
from storyverse.integrations.storage.base import MediaStorage
from storyverse.integrations.storage.supabase import SupabaseMediaStorage
from storyverse.integrations.video import (
    AgnesVideoProvider,
    SelfHostGPUVideoProvider,
    VideoClipRequest,
    VideoProvider,
    ZSkyVideoProvider,
    get_kaggle_kernel_status,
    is_kaggle_auto_start_configured,
    trigger_kaggle_kernel,
)
from storyverse.integrations.video.github_stitch import (
    is_github_stitch_configured,
    trigger_github_stitch_workflow,
)
from storyverse.core.exceptions import MediaConfigurationError
import httpx
from storyverse.modules.characters import service as characters_service
from storyverse.modules.characters.models import Character, CharacterSource
from storyverse.modules.characters.schemas import CharacterResponse
from storyverse.modules.jobs import service as jobs_service
from storyverse.modules.jobs.models import JobType
from storyverse.modules.media.comic_reel import plan_comic_reel
from storyverse.modules.media.director_2d import (
    build_director_cast_sheet,
    plan_director_2d_reel,
    redirect_single_shot_from_prompt,
)
from storyverse.modules.media.video_reel import (
    FREE_PLAN_MAX_VIDEO_SECONDS,
    VideoAspectRatio,
    build_ass_subtitles,
    build_fallback_timeline,
    filter_timeline_for_free_plan,
    get_generation_dims,
    get_negative_prompt_for_style,
    get_render_dims,
    get_style_lead_tag,
    group_timeline_into_shots,
    plan_shot_motion_prompts,
    render_full_mp4,
    stitch_frames_to_gif,
)
from storyverse.modules.media.prompts import (
    build_character_portrait_prompt,
    build_episode_speech_segments,
    build_story_speech_segments,
    build_thumbnail_prompt,
)
from storyverse.modules.media.schemas import (
    AIVideoSubmitRequest,
    AudioTimelineBeatResponse,
    CharacterImageFailure,
    CharacterImageGenerateRequest,
    CharacterImageGenerateResponse,
    ComicReelGenerateRequest,
    ComicReelPanelRegenerateRequest,
    ComicReelPanelResponse,
    ComicReelPlanResponse,
    Director2DCastMember,
    Director2DGenerateRequest,
    Director2DReelPlanResponse,
    Director2DShotDirectRequest,
    Director2DShotResponse,
    EpisodeAudioGenerateRequest,
    EpisodeAudioGenerateResponse,
    EpisodeSoundCueResponse,
    GPUWorkerStatusResponse,
    MediaConfigResponse,
    SceneSoundCueResponse,
    SFXCueItemResponse,
    StoryAudioGenerateRequest,
    StoryAudioGenerateResponse,
    StoryCharactersImagesGenerateRequest,
    StoryCharactersImagesGenerateResponse,
    ThumbnailGenerateRequest,
    ThumbnailGenerateResponse,
    VideoReelGenerateRequest,
    VideoReelPlanResponse,
    VideoReelShotRegenerateRequest,
    VideoReelShotResponse,
    VideoRenderRequest,
    VideoRenderResponse,
    WorkerClaimedJob,
    WorkerClaimResponse,
    WorkerHeartbeatRequest,
    WorkerStitchClip,
    WorkerStitchJob,
)
from storyverse.core.notifications import send_video_ready_email
from storyverse.modules.distribution.models import (
    PublishStatus,
    ReleaseItem,
    SocialPlatform,
)
from storyverse.modules.media.episode_sync import (
    get_active_episode_number,
    get_episode_row,
    snapshot_story_to_episode,
)
from storyverse.modules.media.sound_design import (
    plan_scene_sounds_heuristic,
    synthesize_episodes_with_sound_design,
)
from storyverse.modules.media.worker_state import (
    load_worker_heartbeat,
    save_worker_heartbeat,
)
from storyverse.modules.scripts import service as scripts_service
from storyverse.modules.stories import service as stories_service
from storyverse.modules.stories.models import Story

logger = logging.getLogger(__name__)

_MAX_CLIP_RETRIES = 2
_WORKER_HEARTBEAT: dict[str, Any] = {
    "at": None,
    "gpu_name": None,
    "model": None,
    "queue_size": 0,
}
_WORKER_HEARTBEATS: dict[str, dict[str, Any]] = {
    "2d": {"at": None, "gpu_name": None, "model": None, "queue_size": 0},
    "3d": {"at": None, "gpu_name": None, "model": None, "queue_size": 0},
}


async def _refresh_worker_heartbeat(db: AsyncSession | None) -> dict[str, Any]:
    """Hydrate in-process heartbeat cache from Postgres so serverless lambdas stay in sync."""
    if db is not None:
        try:
            row = await load_worker_heartbeat(db)
            if row:
                _WORKER_HEARTBEAT.update(row)
                _WORKER_HEARTBEATS["2d"].update(row)
                _WORKER_HEARTBEATS["3d"].update(row)
        except Exception as exc:
            logger.debug("Worker heartbeat DB refresh skipped: %s", exc)
    return dict(_WORKER_HEARTBEAT)


async def record_worker_heartbeat(
    db: AsyncSession,
    payload: WorkerHeartbeatRequest,
) -> dict[str, Any]:
    """Persist latest outbound heartbeat for the unified Kaggle MiniMax H3 worker in Postgres."""
    model_name = str(payload.model or settings.gpu_worker_model)
    gpu_name = payload.gpu_name or "Kaggle GPU"
    entry = await save_worker_heartbeat(
        db,
        gpu_name=gpu_name,
        model=model_name,
        queue_size=payload.queue_size,
    )
    _WORKER_HEARTBEAT.update(entry)
    # Unified worker pool: MiniMax H3 renders both 2D and 3D shots from the same queue.
    _WORKER_HEARTBEATS["2d"].update(entry)
    _WORKER_HEARTBEATS["3d"].update(entry)
    return {"status": "ok", "last_heartbeat_at": entry["at"]}


def _is_worker_lane_recent(bucket: str, max_age_seconds: int = 180) -> bool:
    hb = _WORKER_HEARTBEATS.get(bucket) or {}
    raw = hb.get("at")
    if not isinstance(raw, str) or not raw:
        return False
    try:
        dt = datetime.fromisoformat(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        return (datetime.now(UTC) - dt).total_seconds() <= max_age_seconds
    except ValueError:
        return False


def _worker_lane_fields() -> dict[str, Any]:
    hb2 = _WORKER_HEARTBEATS.get("2d") or {}
    hb3 = _WORKER_HEARTBEATS.get("3d") or {}
    return {
        "worker_2d_online": _is_worker_lane_recent("2d"),
        "worker_2d_model": str(hb2["model"]) if hb2.get("model") else None,
        "worker_2d_gpu_name": str(hb2["gpu_name"]) if hb2.get("gpu_name") else None,
        "worker_3d_online": _is_worker_lane_recent("3d"),
        "worker_3d_model": str(hb3["model"]) if hb3.get("model") else None,
        "worker_3d_gpu_name": str(hb3["gpu_name"]) if hb3.get("gpu_name") else None,
    }


def _is_headless_worker_recent(max_age_seconds: int = 180) -> bool:
    raw = _WORKER_HEARTBEAT.get("at")
    if not isinstance(raw, str) or not raw:
        return False
    try:
        dt = datetime.fromisoformat(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        return (datetime.now(UTC) - dt).total_seconds() <= max_age_seconds
    except ValueError:
        return False


def _with_cache_bust(url: str) -> str:
    """Append a fresh version query param so browsers never show a stale 304 asset."""
    sep = "&" if "?" in url else "?"
    return f"{url}{sep}v={int(time.time() * 1000)}"


def get_media_config_summary(
    *,
    image_provider: ImageProvider,
    audio_provider: AudioProvider,
) -> MediaConfigResponse:
    """Return safe runtime provider status without exposing API secrets."""
    img_name = image_provider.provider_name
    aud_name = audio_provider.provider_name

    image_configured = (
        bool(settings.agnes_api_key.strip())
        if img_name == "agnes"
        else bool(settings.cloudflare_account_id.strip() and settings.cloudflare_api_token.strip())
        if img_name == "cloudflare"
        else False
    )
    audio_configured = (
        True
        if aud_name == "edge"
        else bool(settings.sarvam_api_key.strip())
        if aud_name == "sarvam"
        else bool(settings.deepgram_api_key.strip())
        if aud_name == "deepgram"
        else False
    )
    has_supabase_storage = bool(
        settings.supabase_url.strip() and settings.supabase_service_role_key.strip()
    )
    storage_mode = settings.media_storage_provider.strip().lower() or "auto"
    if storage_mode == "supabase" or (storage_mode == "auto" and has_supabase_storage):
        storage_provider = "supabase"
        storage_configured = has_supabase_storage
    elif storage_mode == "local" or (storage_mode == "auto" and os.getenv("VERCEL") != "1"):
        storage_provider = "local"
        storage_configured = True
    else:
        storage_provider = "supabase"
        storage_configured = False

    video_provider = settings.video_provider.strip() or None
    return MediaConfigResponse(
        image_provider=img_name,
        image_model=image_provider.model_name,
        image_configured=image_configured,
        audio_provider=aud_name,
        audio_default_voice=audio_provider.default_voice,
        audio_configured=audio_configured,
        storage_provider=storage_provider,
        storage_configured=storage_configured,
        video_provider=video_provider,
        video_enabled=False,
    )


async def generate_story_thumbnail(
    db: AsyncSession,
    *,
    image_provider: ImageProvider,
    storage: MediaStorage,
    story_id: uuid.UUID,
    payload: ThumbnailGenerateRequest,
    owner_id: str,
    owner_email: str | None = None,
) -> ThumbnailGenerateResponse:
    """Generate and persist a cover thumbnail image (per-episode when episodic)."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    target_ep_num: int | None = payload.episode_number
    if target_ep_num is None and int(story.episode_count or 1) > 1:
        target_ep_num = get_active_episode_number(story)

    ep_title: str | None = None
    ep_summary: str | None = None
    if target_ep_num is not None:
        for ep_plan in story.episode_plans or []:
            if isinstance(ep_plan, dict) and int(ep_plan.get("episode_number") or 0) == target_ep_num:
                ep_title = str(ep_plan.get("title") or "") or None
                ep_summary = str(ep_plan.get("summary") or "") or None
                break

    characters = await characters_service.list_characters(
        db,
        owner_id=owner_id,
        story_id=story.id,
    )
    prompt = build_thumbnail_prompt(
        story,
        style=payload.style,
        custom_prompt=payload.prompt,
        characters=characters,
        episode_number=target_ep_num,
        episode_title=ep_title,
        episode_summary=ep_summary,
    )

    job = await jobs_service.create_running_job(
        db,
        job_type=JobType.THUMBNAIL_GENERATION,
        provider=image_provider.provider_name,
        story_id=story.id,
        owner_id=owner_id,
        owner_email=owner_email,
        payload={"style": payload.style, "prompt": prompt[:500]},
    )

    try:
        # Feed Character Vault portrait images into the thumbnail so Vault <-> Thumbnail <-> Video match!
        ref_uris: list[str] = []
        ref_labels: list[str] = []
        lead_bytes: bytes | None = None
        for ch in characters[:3]:
            img_url = (ch.image_url or "").strip()
            if not img_url:
                continue
            try:
                raw_portrait = await _read_media_bytes(img_url)
                if raw_portrait:
                    if lead_bytes is None:
                        lead_bytes = raw_portrait
                    ref_uris.append(bytes_to_data_uri(raw_portrait))
                    short_desc = (ch.description or "").strip()[:80]
                    ref_labels.append(
                        f"<Picture {len(ref_uris)}> is {ch.name} ({short_desc})"
                        if short_desc
                        else f"<Picture {len(ref_uris)}> is {ch.name}"
                    )
            except Exception as ref_exc:
                logger.warning("Skipping thumbnail reference portrait for %s: %s", ch.name, ref_exc)

        image: ImageGenerationResult | None = None
        if ref_uris and isinstance(image_provider, AgnesImageProvider):
            ref_prompt = (
                f"Reference cast: {'; '.join(ref_labels)}. "
                "Keep each character's exact face, hairstyle, outfit, and colors from the reference pictures. "
                f"{prompt}"
            )
            try:
                image = await image_provider.generate_with_references(
                    prompt=ref_prompt,
                    aspect_ratio="16:9",
                    width=1280,
                    height=720,
                    reference_images=tuple(ref_uris),
                )
            except Exception as ag_exc:
                logger.warning("Agnes ref thumbnail failed, falling back to text-only: %s", ag_exc)
        elif lead_bytes and isinstance(image_provider, CloudflareImageProvider):
            try:
                image = await image_provider.generate_pose_frame(
                    prompt=(
                        "Keep the exact same character face, outfit, colors, and style as the input image. "
                        f"{prompt}"
                    ),
                    width=1024,
                    height=576,
                    input_image_bytes=lead_bytes,
                )
            except Exception as cf_exc:
                logger.warning("Cloudflare ref thumbnail failed, falling back to text-only: %s", cf_exc)

        if image is None:
            image = await image_provider.generate_image(
                ImageGenerationRequest(
                    prompt=prompt,
                    width=1280,
                    height=720,
                    aspect_ratio="16:9",
                    steps=payload.steps,
                )
            )
        storage_path = (
            f"stories/{story.id}/episodes/{target_ep_num}/thumbnail.{image.extension}"
            if target_ep_num is not None
            else f"stories/{story.id}/thumbnail.{image.extension}"
        )
        public_url = _with_cache_bust(
            await storage.upload_bytes(
                path=storage_path,
                data=image.data,
                content_type=image.content_type,
            )
        )
    except Exception as exc:
        await jobs_service.fail_job(db, job, error_message=str(exc))
        await db.commit()
        raise

    active_ep_num = get_active_episode_number(story)
    if target_ep_num is not None:
        ep_row = await get_episode_row(db, story.id, target_ep_num)
        if ep_row is not None:
            ep_row.thumbnail_url = public_url
            ep_row.thumbnail_prompt = prompt

    if target_ep_num is None or target_ep_num == active_ep_num:
        story.thumbnail_url = public_url
        story.thumbnail_prompt = prompt
        existing_plan = dict(story.video_reel_plan or {})
        if "thumbnail_approved_url" in existing_plan:
            existing_plan["thumbnail_approved_url"] = None
            story.video_reel_plan = existing_plan
    await db.flush()

    await jobs_service.complete_job(
        db,
        job,
        result={
            "thumbnail_url": public_url,
            "model": image.model,
            "storage": storage.provider_name,
            "episode_number": target_ep_num,
        },
    )
    return ThumbnailGenerateResponse(
        job_id=job.id,
        story_id=story.id,
        thumbnail_url=public_url,
        prompt=prompt,
        provider=image.provider,
        model=image.model,
        episode_number=target_ep_num,
    )


async def approve_story_thumbnail(
    db: AsyncSession,
    *,
    story_id: uuid.UUID,
    owner_id: str,
) -> dict[str, Any]:
    """Approve the current story thumbnail and sync it across production records."""
    from storyverse.modules.productions.models import Production

    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    if not story.thumbnail_url:
        raise DomainValidationError("Generate a thumbnail first before approving it.")

    plan = dict(story.video_reel_plan or {})
    plan["thumbnail_approved_url"] = story.thumbnail_url
    story.video_reel_plan = plan

    prod_res = await db.execute(select(Production).where(Production.story_id == story.id))
    for prod in prod_res.scalars().all():
        prod.thumbnail_url = story.thumbnail_url

    await db.flush()
    return {
        "story_id": story.id,
        "thumbnail_url": story.thumbnail_url,
        "approved": True,
    }


async def _sync_characters_from_outline(
    db: AsyncSession,
    story: Story,
    *,
    owner_id: str,
    owner_email: str | None,
) -> list[Character]:
    """Ensure every character listed in `story.character_arcs` has a Character row."""
    existing = await characters_service.list_characters(
        db,
        owner_id=owner_id,
        story_id=story.id,
    )
    by_name = {c.name.strip().lower(): c for c in existing}

    arcs = story.character_arcs or []
    created_any = False
    for arc in arcs:
        if not isinstance(arc, dict):
            continue
        name = str(arc.get("name") or "").strip()
        if not name:
            continue
        key = name.lower()
        # Prefer concrete visual appearance (`visual_description`) over plot summary (`arc`)
        # so image/video models receive repeatable look/outfit cues instead of story exposition!
        visual_desc = str(arc.get("visual_description") or "").strip()
        fallback_arc = str(arc.get("arc") or "").strip()
        raw_gender = str(arc.get("gender") or "").strip().lower()
        arc_gender = raw_gender if raw_gender in {"male", "female"} else None
        description = (visual_desc or fallback_arc) or None
        if key in by_name:
            existing_char = by_name[key]
            if visual_desc and (not existing_char.description or not existing_char.description.strip()):
                existing_char.description = visual_desc
                created_any = True
            if arc_gender:
                attrs = dict(existing_char.attributes or {})
                if attrs.get("gender") != arc_gender:
                    attrs["gender"] = arc_gender
                    existing_char.attributes = attrs
                    created_any = True
            continue
        char = Character(
            owner_id=owner_id,
            owner_email=owner_email,
            story_id=story.id,
            name=name[:120],
            source=CharacterSource.AI_GENERATED,
            description=description,
            attributes={"gender": arc_gender} if arc_gender else None,
        )
        db.add(char)
        existing.append(char)
        by_name[key] = char
        created_any = True

    if created_any:
        await db.flush()
        for char in existing:
            await db.refresh(char)
    return existing


async def generate_character_image(
    db: AsyncSession,
    *,
    image_provider: ImageProvider,
    storage: MediaStorage,
    character_id: uuid.UUID,
    payload: CharacterImageGenerateRequest,
    owner_id: str,
    owner_email: str | None = None,
) -> CharacterImageGenerateResponse:
    """Generate and persist a portrait image for one character."""
    character = await characters_service.get_character(db, character_id, owner_id=owner_id)
    story: Story | None = None
    if character.story_id is not None:
        stmt = select(Story).where(
            Story.id == character.story_id,
            Story.owner_id == owner_id,
        )
        story = (await db.execute(stmt)).scalar_one_or_none()

    prompt = build_character_portrait_prompt(
        character,
        story,
        style=payload.style,
        custom_prompt=payload.prompt,
    )
    job = await jobs_service.create_running_job(
        db,
        job_type=JobType.CHARACTER_GENERATION,
        provider=image_provider.provider_name,
        story_id=character.story_id,
        owner_id=owner_id,
        owner_email=owner_email,
        payload={
            "character_id": str(character.id),
            "character_name": character.name,
            "style": payload.style,
        },
    )

    try:
        image = await image_provider.generate_image(
            ImageGenerationRequest(
                prompt=prompt,
                width=768,
                height=1024,
                aspect_ratio="3:4",
                steps=payload.steps,
            )
        )
        owner_segment = f"stories/{character.story_id}" if character.story_id else f"users/{owner_id}"
        storage_path = f"{owner_segment}/characters/{character.id}.{image.extension}"
        public_url = _with_cache_bust(
            await storage.upload_bytes(
                path=storage_path,
                data=image.data,
                content_type=image.content_type,
            )
        )
    except Exception as exc:
        await jobs_service.fail_job(db, job, error_message=str(exc))
        await db.commit()
        raise

    character.image_url = public_url
    character.avatar_provider_ref = f"{image.provider}:{image.model}"
    await db.flush()
    await db.refresh(character)

    await jobs_service.complete_job(
        db,
        job,
        result={
            "character_id": str(character.id),
            "image_url": public_url,
            "model": image.model,
            "storage": storage.provider_name,
        },
    )
    return CharacterImageGenerateResponse(
        job_id=job.id,
        character=CharacterResponse.model_validate(character),
        prompt=prompt,
        provider=image.provider,
        model=image.model,
    )


async def generate_all_story_character_images(
    db: AsyncSession,
    *,
    image_provider: ImageProvider,
    storage: MediaStorage,
    story_id: uuid.UUID,
    payload: StoryCharactersImagesGenerateRequest,
    owner_id: str,
    owner_email: str | None = None,
) -> StoryCharactersImagesGenerateResponse:
    """Generate portrait images for every character attached to a story."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    if payload.sync_from_outline:
        characters = await _sync_characters_from_outline(
            db,
            story,
            owner_id=owner_id,
            owner_email=owner_email,
        )
    else:
        characters = await characters_service.list_characters(
            db,
            owner_id=owner_id,
            story_id=story.id,
        )

    if not characters:
        raise DomainValidationError(
            "No characters found for this story yet. Generate an outline or add characters first."
        )

    targets = []
    for c in characters:
        url = (c.image_url or "").strip()
        if payload.overwrite or not url:
            targets.append(c)
            continue
        # Heal broken local dev URLs (e.g. after container rebuild without volume mount).
        if storage.provider_name == "local" and "/media/" in url:
            rel_path = url.split("/media/", 1)[1].split("?", 1)[0]
            from storyverse.integrations.storage import resolve_local_media_dir

            if not (resolve_local_media_dir(settings) / rel_path).exists():
                targets.append(c)
    skipped_count = len(characters) - len(targets)

    # Generate image bytes concurrently with a conservative limit to respect API rate limits.
    semaphore = asyncio.Semaphore(2)

    async def _gen_one(char: Character) -> tuple[Character, str | None, str | None]:
        prompt = build_character_portrait_prompt(char, story, style=payload.style)
        async with semaphore:
            try:
                image = await image_provider.generate_image(
                    ImageGenerationRequest(
                        prompt=prompt,
                        width=768,
                        height=1024,
                        aspect_ratio="3:4",
                        steps=payload.steps,
                    )
                )
                storage_path = f"stories/{story.id}/characters/{char.id}.{image.extension}"
                public_url = _with_cache_bust(
                    await storage.upload_bytes(
                        path=storage_path,
                        data=image.data,
                        content_type=image.content_type,
                    )
                )
                return char, public_url, None
            except Exception as exc:
                return char, None, str(exc)

    results = await asyncio.gather(*[_gen_one(c) for c in targets])

    failures: list[CharacterImageFailure] = []
    generated_count = 0
    for char, public_url, error in results:
        if public_url is not None:
            char.image_url = public_url
            char.avatar_provider_ref = f"{image_provider.provider_name}:{image_provider.model_name}"
            generated_count += 1
        elif error is not None:
            failures.append(
                CharacterImageFailure(
                    character_id=char.id,
                    name=char.name,
                    error=error,
                )
            )

    if generated_count > 0:
        job = await jobs_service.create_running_job(
            db,
            job_type=JobType.CHARACTER_GENERATION,
            provider=image_provider.provider_name,
            story_id=story.id,
            owner_id=owner_id,
            owner_email=owner_email,
            payload={
                "batch": True,
                "style": payload.style,
                "requested": len(targets),
            },
        )
        await jobs_service.complete_job(
            db,
            job,
            result={
                "generated_count": generated_count,
                "skipped_count": skipped_count,
                "failure_count": len(failures),
            },
        )
        await db.flush()
        for char in characters:
            await db.refresh(char)

    return StoryCharactersImagesGenerateResponse(
        story_id=story.id,
        generated_count=generated_count,
        skipped_count=skipped_count,
        characters=[CharacterResponse.model_validate(c) for c in characters],
        failures=failures,
        provider=image_provider.provider_name,
        model=image_provider.model_name,
    )


async def preview_story_sound_cues(
    db: AsyncSession,
    *,
    story_id: uuid.UUID,
    owner_id: str,
) -> list[EpisodeSoundCueResponse]:
    """Return instant heuristic ambience & SFX cues for the UI Read-Along Script Viewer."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    episodes = await scripts_service.list_episodes(db, story.id)
    output: list[EpisodeSoundCueResponse] = []
    for ep in sorted(episodes, key=lambda e: e.episode_number):
        scenes_resp: list[SceneSoundCueResponse] = []
        for idx, sc in enumerate(ep.script_scenes or []):
            plan = plan_scene_sounds_heuristic(sc, settings.sfx_effect_volume)
            scenes_resp.append(
                SceneSoundCueResponse(
                    scene_number=int(sc.get("scene_number") or idx + 1),
                    ambience=plan.ambience,
                    cues=[
                        SFXCueItemResponse(
                            sfx_type=c.sfx_type,
                            prompt=c.prompt,
                            anchor=c.anchor,
                            duration_seconds=c.duration_seconds,
                        )
                        for c in plan.cues
                    ],
                )
            )
        output.append(EpisodeSoundCueResponse(episode_number=ep.episode_number, scenes=scenes_resp))
    return output


async def generate_story_audio(
    db: AsyncSession,
    *,
    audio_provider: AudioProvider,
    storage: MediaStorage,
    sfx_provider: SFXProvider | None = None,
    llm: LLMProvider | None = None,
    story_id: uuid.UUID,
    payload: StoryAudioGenerateRequest,
    owner_id: str,
    owner_email: str | None = None,
) -> StoryAudioGenerateResponse:
    """Synthesize the entire story (with optional ambience & SFX) to one MP3."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    episodes = await scripts_service.list_episodes(db, story.id)
    characters = await characters_service.list_characters(
        db,
        owner_id=owner_id,
        story_id=story.id,
    )

    narrator_voice = (payload.voice or audio_provider.default_voice).strip()
    if audio_provider.provider_name == "sarvam":
        from storyverse.integrations.audio.sarvam import (
            get_sarvam_voice_pools,
            infer_sarvam_language_code,
            is_sarvam_voice,
        )
        from storyverse.integrations.audio.edge import normalize_language_code

        target_lang = normalize_language_code(story.language)
        if not is_sarvam_voice(narrator_voice) or (
            not payload.voice and infer_sarvam_language_code(narrator_voice) != target_lang
        ):
            m_pool, _f_pool = get_sarvam_voice_pools(story.language)
            narrator_voice = m_pool[0]
    mode: Literal["multi_voice", "narrator"] = payload.mode
    scripted_episodes = [ep for ep in sorted(episodes, key=lambda e: e.episode_number) if ep.script_scenes]
    use_sfx = bool(payload.include_sfx and sfx_provider is not None and scripted_episodes)

    dialogue_only = payload.dialogue_only
    segments = build_story_speech_segments(
        story,
        episodes,
        characters,
        narrator_voice=narrator_voice,
        multi_voice=(mode == "multi_voice"),
        include_title=(not dialogue_only),
        dialogue_only=dialogue_only,
    )
    if not segments:
        raise DomainValidationError(
            "This story has no text to narrate yet. Add a prompt, outline, or episode scripts first."
        )

    job = await jobs_service.create_running_job(
        db,
        job_type=JobType.AUDIO_GENERATION,
        provider=audio_provider.provider_name,
        story_id=story.id,
        owner_id=owner_id,
        owner_email=owner_email,
        payload={
            "scope": "story",
            "voice": narrator_voice,
            "mode": mode,
            "include_sfx": use_sfx,
            "episode_count": len(episodes),
        },
    )

    try:
        if use_sfx and sfx_provider is not None:
            mixed = await synthesize_episodes_with_sound_design(
                story_title=story.title,
                episodes=scripted_episodes,
                characters=characters,
                audio_provider=audio_provider,
                sfx_provider=sfx_provider,
                llm=llm,
                narrator_voice=narrator_voice,
                multi_voice=(mode == "multi_voice"),
                include_title=(len(scripted_episodes) > 1 and not dialogue_only),
                dialogue_only=dialogue_only,
                language=story.language,
            )
            audio_bytes = mixed.data
            content_type = mixed.content_type
            extension = mixed.extension
            duration_sec = mixed.estimated_duration_seconds
            char_count = mixed.character_count
            chunk_count = mixed.chunk_count
            provider_name = mixed.provider
            model_name = mixed.model
            sfx_prov_name = mixed.sfx_provider
            sfx_count = mixed.sfx_count
            ambience_beds = mixed.ambience_beds
            audio_timeline = mixed.timeline
        else:
            audio = await audio_provider.synthesize(
                AudioSynthesisRequest(
                    segments=segments,
                    default_voice=narrator_voice,
                )
            )
            audio_bytes = audio.data
            content_type = audio.content_type
            extension = audio.extension
            duration_sec = audio.estimated_duration_seconds
            char_count = audio.character_count
            chunk_count = audio.chunk_count
            provider_name = audio.provider
            model_name = audio.model
            sfx_prov_name = None
            sfx_count = 0
            ambience_beds = []
            audio_timeline = []

        storage_path = f"stories/{story.id}/audio/full-story.{extension}"
        public_url = _with_cache_bust(
            await storage.upload_bytes(
                path=storage_path,
                data=audio_bytes,
                content_type=content_type,
            )
        )
    except Exception as exc:
        await jobs_service.fail_job(db, job, error_message=str(exc))
        await db.commit()
        raise

    story.audio_url = public_url
    story.audio_duration_seconds = duration_sec
    story.audio_voice = narrator_voice
    story.audio_timeline = audio_timeline or build_fallback_timeline(story, episodes)
    await db.flush()

    await jobs_service.complete_job(
        db,
        job,
        result={
            "audio_url": public_url,
            "duration_seconds": duration_sec,
            "character_count": char_count,
            "chunk_count": chunk_count,
            "sfx_provider": sfx_prov_name,
            "sfx_count": sfx_count,
            "ambience_beds": ambience_beds,
            "storage": storage.provider_name,
        },
    )
    return StoryAudioGenerateResponse(
        job_id=job.id,
        story_id=story.id,
        audio_url=public_url,
        duration_seconds=duration_sec,
        voice=narrator_voice,
        mode=mode,
        character_count=char_count,
        chunk_count=chunk_count,
        provider=provider_name,
        model=model_name,
        sfx_provider=sfx_prov_name,
        sfx_count=sfx_count,
        ambience_beds=ambience_beds,
    )


async def generate_episode_audio(
    db: AsyncSession,
    *,
    audio_provider: AudioProvider,
    storage: MediaStorage,
    sfx_provider: SFXProvider | None = None,
    llm: LLMProvider | None = None,
    story_id: uuid.UUID,
    episode_number: int,
    payload: EpisodeAudioGenerateRequest,
    owner_id: str,
    owner_email: str | None = None,
) -> EpisodeAudioGenerateResponse:
    """Synthesize a single episode script (with optional ambience & SFX) into one MP3."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    episode = await scripts_service.get_episode(db, story.id, episode_number)
    characters = await characters_service.list_characters(
        db,
        owner_id=owner_id,
        story_id=story.id,
    )

    narrator_voice = (payload.voice or audio_provider.default_voice).strip()
    if audio_provider.provider_name == "sarvam":
        from storyverse.integrations.audio.sarvam import (
            get_sarvam_voice_pools,
            infer_sarvam_language_code,
            is_sarvam_voice,
        )
        from storyverse.integrations.audio.edge import normalize_language_code

        target_lang = normalize_language_code(story.language)
        if not is_sarvam_voice(narrator_voice) or (
            not payload.voice and infer_sarvam_language_code(narrator_voice) != target_lang
        ):
            m_pool, _f_pool = get_sarvam_voice_pools(story.language)
            narrator_voice = m_pool[0]
    mode: Literal["multi_voice", "narrator"] = payload.mode
    use_sfx = bool(payload.include_sfx and sfx_provider is not None and episode.script_scenes)

    dialogue_only = payload.dialogue_only
    segments = build_episode_speech_segments(
        episode,
        characters=characters,
        narrator_voice=narrator_voice,
        multi_voice=(mode == "multi_voice"),
        include_title=False,
        dialogue_only=dialogue_only,
        language=story.language,
    )
    if not segments:
        raise DomainValidationError(
            f"Episode {episode_number} has no script text to narrate yet."
        )

    job = await jobs_service.create_running_job(
        db,
        job_type=JobType.AUDIO_GENERATION,
        provider=audio_provider.provider_name,
        story_id=story.id,
        episode_id=episode.id,
        owner_id=owner_id,
        owner_email=owner_email,
        payload={
            "scope": "episode",
            "episode_number": episode_number,
            "voice": narrator_voice,
            "mode": mode,
            "include_sfx": use_sfx,
        },
    )

    try:
        if use_sfx and sfx_provider is not None:
            mixed = await synthesize_episodes_with_sound_design(
                story_title=story.title,
                episodes=[episode],
                characters=characters,
                audio_provider=audio_provider,
                sfx_provider=sfx_provider,
                llm=llm,
                narrator_voice=narrator_voice,
                multi_voice=(mode == "multi_voice"),
                include_title=False,
                dialogue_only=dialogue_only,
                language=story.language,
            )
            audio_bytes = mixed.data
            content_type = mixed.content_type
            extension = mixed.extension
            duration_sec = mixed.estimated_duration_seconds
            char_count = mixed.character_count
            chunk_count = mixed.chunk_count
            provider_name = mixed.provider
            model_name = mixed.model
            sfx_prov_name = mixed.sfx_provider
            sfx_count = mixed.sfx_count
            ambience_beds = mixed.ambience_beds
            ep_timeline = mixed.timeline
        else:
            audio = await audio_provider.synthesize(
                AudioSynthesisRequest(
                    segments=segments,
                    default_voice=narrator_voice,
                )
            )
            audio_bytes = audio.data
            content_type = audio.content_type
            extension = audio.extension
            duration_sec = audio.estimated_duration_seconds
            char_count = audio.character_count
            chunk_count = audio.chunk_count
            provider_name = audio.provider
            model_name = audio.model
            sfx_prov_name = None
            sfx_count = 0
            ambience_beds = []
            ep_timeline = []

        storage_path = (
            f"stories/{story.id}/audio/episode-{episode_number:02d}.{extension}"
        )
        public_url = _with_cache_bust(
            await storage.upload_bytes(
                path=storage_path,
                data=audio_bytes,
                content_type=content_type,
            )
        )
    except Exception as exc:
        await jobs_service.fail_job(db, job, error_message=str(exc))
        await db.commit()
        raise

    episode.audio_url = public_url
    episode.audio_duration_seconds = duration_sec
    episode.audio_timeline = ep_timeline or build_fallback_timeline(story, [episode])
    await db.flush()

    await jobs_service.complete_job(
        db,
        job,
        result={
            "audio_url": public_url,
            "duration_seconds": duration_sec,
            "character_count": char_count,
            "chunk_count": chunk_count,
            "sfx_provider": sfx_prov_name,
            "sfx_count": sfx_count,
            "ambience_beds": ambience_beds,
            "storage": storage.provider_name,
        },
    )
    return EpisodeAudioGenerateResponse(
        job_id=job.id,
        story_id=story.id,
        episode_id=episode.id,
        episode_number=episode_number,
        audio_url=public_url,
        duration_seconds=duration_sec,
        voice=narrator_voice,
        mode=mode,
        character_count=char_count,
        chunk_count=chunk_count,
        provider=provider_name,
        model=model_name,
        sfx_provider=sfx_prov_name,
        sfx_count=sfx_count,
        ambience_beds=ambience_beds,
    )


async def generate_comic_reel(
    db: AsyncSession,
    *,
    image_provider: ImageProvider,
    storage: MediaStorage,
    llm: LLMProvider | None,
    story_id: uuid.UUID,
    payload: ComicReelGenerateRequest,
    owner_id: str,
    owner_email: str | None = None,
) -> ComicReelPlanResponse:
    """Free-tier ($0) Hybrid Comic Reel generator using Cloudflare FLUX + Canvas overlays."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    episodes = await scripts_service.list_episodes(db, story.id)
    characters = await characters_service.list_characters(
        db,
        owner_id=owner_id,
        story_id=story.id,
    )

    plan = await plan_comic_reel(
        story,
        episodes,
        characters,
        llm=llm,
        panel_count=payload.panel_count,
        visual_style=payload.visual_style,
        layout=payload.layout,
        hook_override=payload.hook_banner,
    )

    job = await jobs_service.create_running_job(
        db,
        job_type=JobType.STORYBOARD_GENERATION,
        provider=image_provider.provider_name,
        story_id=story.id,
        owner_id=owner_id,
        owner_email=owner_email,
        payload={
            "mode": "free_comic_reel",
            "panel_count": len(plan["panels"]),
            "visual_style": payload.visual_style,
            "layout": payload.layout,
        },
    )

    semaphore = asyncio.Semaphore(2)
    failures: list[str] = []
    panel_w, panel_h, panel_ar = (1024, 768, "4:3") if payload.layout == "split_2panel" else (1024, 1024, "1:1")
    portrait_cache: dict[str, bytes | None] = {}
    used_models: list[str] = []

    async def _gen_panel(panel: dict) -> None:
        async with semaphore:
            try:
                matched_char = _match_character_for_shot(panel, characters)
                ref_portrait = (
                    await _load_character_portrait_bytes(matched_char, portrait_cache)
                    if matched_char is not None
                    else None
                )
                base_prompt = str(panel["image_prompt"])
                if isinstance(image_provider, AgnesImageProvider) and ref_portrait is not None:
                    seeded_prompt = (
                        f"Match the character {matched_char.name if matched_char else ''} "
                        f"(outfit colors, headwear/hairstyle, key props, silhouette) from the reference image. "
                        f"{base_prompt}"
                    )
                    try:
                        img = await image_provider.generate_with_references(
                            prompt=seeded_prompt,
                            aspect_ratio=panel_ar,
                            width=panel_w,
                            height=panel_h,
                            reference_images=(bytes_to_data_uri(ref_portrait),),
                        )
                    except Exception as seed_exc:
                        logger.warning(
                            "Agnes ref comic panel %s failed (%s); falling back to text-only.",
                            panel.get("panel_number"),
                            seed_exc,
                        )
                        img = await image_provider.generate_image(
                            ImageGenerationRequest(
                                prompt=base_prompt,
                                width=panel_w,
                                height=panel_h,
                                aspect_ratio=panel_ar,
                                steps=payload.steps,
                            )
                        )
                elif isinstance(image_provider, CloudflareImageProvider) and ref_portrait is not None:
                    seeded_prompt = (
                        f"Keep the exact character identity, face features, hairstyle/headwear, outfit colors, "
                        f"and accessories of {matched_char.name if matched_char else 'the character'} from the reference image, "
                        f"drawn cleanly in this target style: {base_prompt}"
                    )
                    try:
                        img = await image_provider.generate_pose_frame(
                            prompt=seeded_prompt,
                            width=panel_w,
                            height=panel_h,
                            input_image_bytes=ref_portrait,
                        )
                    except Exception as seed_exc:
                        logger.warning(
                            "Portrait-seeded comic panel %s failed (%s); falling back to unseeded.",
                            panel.get("panel_number"),
                            seed_exc,
                        )
                        img = await image_provider.generate_image(
                            ImageGenerationRequest(
                                prompt=base_prompt,
                                width=panel_w,
                                height=panel_h,
                                aspect_ratio=panel_ar,
                                steps=payload.steps,
                            )
                        )
                else:
                    img = await image_provider.generate_image(
                        ImageGenerationRequest(
                            prompt=base_prompt,
                            width=panel_w,
                            height=panel_h,
                            aspect_ratio=panel_ar,
                            steps=payload.steps,
                        )
                    )
                used_models.append(img.model)
                storage_path = (
                    f"stories/{story.id}/reel/panel-{int(panel['panel_number']):02d}.{img.extension}"
                )
                url = _with_cache_bust(
                    await storage.upload_bytes(
                        path=storage_path,
                        data=img.data,
                        content_type=img.content_type,
                    )
                )
                panel["image_url"] = url
            except Exception as exc:
                failures.append(f"Panel {panel['panel_number']}: {exc}")

    try:
        await asyncio.gather(*[_gen_panel(p) for p in plan["panels"]])
    except Exception as exc:
        await jobs_service.fail_job(db, job, error_message=str(exc))
        await db.commit()
        raise

    model_used = used_models[0] if used_models else image_provider.model_name
    plan["provider"] = image_provider.provider_name
    plan["model"] = model_used
    existing_reel = story.comic_reel_plan or {}
    if isinstance(existing_reel, dict) and "director_reel" in existing_reel:
        plan["director_reel"] = existing_reel["director_reel"]
    story.comic_reel_plan = plan
    await db.flush()

    await jobs_service.complete_job(
        db,
        job,
        result={
            "panel_count": len(plan["panels"]),
            "generated": sum(1 for p in plan["panels"] if p.get("image_url")),
            "failures": len(failures),
            "model": model_used,
        },
    )

    return ComicReelPlanResponse(
        story_id=story.id,
        hook_banner=str(plan["hook_banner"]),
        punchline_banner=str(plan["punchline_banner"]),
        visual_style=plan["visual_style"],
        layout=plan["layout"],
        character_style_sheet=plan.get("character_style_sheet"),
        exact_sync=bool(plan.get("exact_sync", False)),
        total_duration_seconds=float(plan.get("total_duration_seconds") or 16.0),
        panels=[ComicReelPanelResponse.model_validate(p) for p in plan["panels"]],
        provider=image_provider.provider_name,
        model=model_used,
        failures=failures,
    )


async def regenerate_comic_reel_panel(
    db: AsyncSession,
    *,
    image_provider: ImageProvider,
    storage: MediaStorage,
    story_id: uuid.UUID,
    panel_number: int,
    payload: ComicReelPanelRegenerateRequest,
    owner_id: str,
) -> ComicReelPlanResponse:
    """Regenerate one comic reel panel image without re-running the entire reel."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    plan = dict(story.comic_reel_plan or {})
    panels = [dict(p) for p in (plan.get("panels") or [])]
    target = next((p for p in panels if int(p.get("panel_number") or 0) == panel_number), None)
    if target is None:
        raise DomainValidationError(f"Comic reel panel {panel_number} not found.")

    panel_layout = str(plan.get("layout") or "split_2panel")
    panel_w, panel_h, panel_ar = (1024, 768, "4:3") if panel_layout == "split_2panel" else (1024, 1024, "1:1")
    prompt = payload.prompt.strip() if payload.prompt and payload.prompt.strip() else str(target["image_prompt"])
    characters = await characters_service.list_characters(
        db,
        owner_id=owner_id,
        story_id=story.id,
    )
    matched_char = _match_character_for_shot(target, characters)
    ref_portrait = (
        await _load_character_portrait_bytes(matched_char, {})
        if matched_char is not None
        else None
    )
    if isinstance(image_provider, AgnesImageProvider) and ref_portrait is not None:
        seeded_prompt = (
            f"Match the character {matched_char.name if matched_char else ''} "
            f"(outfit colors, headwear/hairstyle, key props, silhouette) from the reference image. "
            f"{prompt}"
        )
        try:
            img = await image_provider.generate_with_references(
                prompt=seeded_prompt,
                aspect_ratio=panel_ar,
                width=panel_w,
                height=panel_h,
                reference_images=(bytes_to_data_uri(ref_portrait),),
            )
        except Exception as seed_exc:
            logger.warning(
                "Agnes ref redraw for comic panel %s failed (%s); falling back to text-only.",
                panel_number,
                seed_exc,
            )
            img = await image_provider.generate_image(
                ImageGenerationRequest(
                    prompt=prompt,
                    width=panel_w,
                    height=panel_h,
                    aspect_ratio=panel_ar,
                    steps=payload.steps,
                )
            )
    elif isinstance(image_provider, CloudflareImageProvider) and ref_portrait is not None:
        seeded_prompt = (
            f"Keep the exact character identity, face features, hairstyle/headwear, outfit colors, "
            f"and accessories of {matched_char.name if matched_char else 'the character'} from the reference image, "
            f"drawn cleanly in this target style: {prompt}"
        )
        try:
            img = await image_provider.generate_pose_frame(
                prompt=seeded_prompt,
                width=panel_w,
                height=panel_h,
                input_image_bytes=ref_portrait,
            )
        except Exception as seed_exc:
            logger.warning(
                "Portrait-seeded redraw for comic panel %s failed (%s); falling back to unseeded.",
                panel_number,
                seed_exc,
            )
            img = await image_provider.generate_image(
                ImageGenerationRequest(
                    prompt=prompt,
                    width=panel_w,
                    height=panel_h,
                    aspect_ratio=panel_ar,
                    steps=payload.steps,
                )
            )
    else:
        img = await image_provider.generate_image(
            ImageGenerationRequest(
                prompt=prompt,
                width=panel_w,
                height=panel_h,
                aspect_ratio=panel_ar,
                steps=payload.steps,
            )
        )
    storage_path = f"stories/{story.id}/reel/panel-{panel_number:02d}.{img.extension}"
    url = _with_cache_bust(
        await storage.upload_bytes(
            path=storage_path,
            data=img.data,
            content_type=img.content_type,
        )
    )
    target["image_prompt"] = prompt
    target["image_url"] = url
    plan["panels"] = panels
    story.comic_reel_plan = plan
    await db.flush()

    return ComicReelPlanResponse(
        story_id=story.id,
        hook_banner=str(plan.get("hook_banner") or story.title),
        punchline_banner=str(plan.get("punchline_banner") or ""),
        visual_style=plan.get("visual_style") or "comic_explainer",
        layout=plan.get("layout") or "split_2panel",
        character_style_sheet=plan.get("character_style_sheet"),
        exact_sync=bool(plan.get("exact_sync", False)),
        total_duration_seconds=float(plan.get("total_duration_seconds") or 16.0),
        panels=[ComicReelPanelResponse.model_validate(p) for p in panels],
        provider=str(plan.get("provider") or image_provider.provider_name),
        model=str(plan.get("model") or image_provider.model_name),
    )


async def _read_media_bytes(url: str) -> bytes:
    """Read previously stored asset bytes from local disk (fast) or HTTP URL."""
    cleaned = url.strip()
    if "/media/" in cleaned:
        from storyverse.integrations.storage import resolve_local_media_dir

        rel_path = cleaned.split("/media/", 1)[1].split("?", 1)[0]
        local_path = resolve_local_media_dir(settings) / rel_path
        if local_path.exists():
            return await asyncio.to_thread(local_path.read_bytes)
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.get(cleaned)
        resp.raise_for_status()
        return resp.content


async def _generate_shot_gif_bytes(
    image_provider: ImageProvider,
    *,
    base_prompt: str,
    pose_edits: list[str],
    width: int,
    height: int,
    shot_duration_sec: float = 4.5,
    reference_portrait_bytes: bytes | None = None,
) -> tuple[bytes, str]:
    """Generate 2-3 consistent character pose frames (FLUX.2 klein) and stitch into a looping GIF."""
    frame_bytes: list[bytes] = []
    if isinstance(image_provider, CloudflareImageProvider):
        seeded_prompt = (
            f"Keep the exact character face, outfit, colors, and style from the reference portrait. {base_prompt}"
            if reference_portrait_bytes is not None
            else base_prompt
        )
        try:
            pose1 = await image_provider.generate_pose_frame(
                prompt=seeded_prompt,
                width=width,
                height=height,
                input_image_bytes=reference_portrait_bytes,
            )
        except Exception:
            if reference_portrait_bytes is None:
                raise
            # Retry unseeded so Cloudflare can fall back to flux-1-schnell on HTTP 429.
            pose1 = await image_provider.generate_pose_frame(
                prompt=base_prompt,
                width=width,
                height=height,
                input_image_bytes=None,
            )
        frame_bytes.append(pose1.data)
        for edit_prompt in pose_edits:
            try:
                edited = await image_provider.generate_pose_frame(
                    prompt=edit_prompt,
                    width=width,
                    height=height,
                    input_image_bytes=pose1.data,
                )
                frame_bytes.append(edited.data)
            except Exception as exc:
                import logging

                logging.getLogger(__name__).warning("Pose edit failed (%s); continuing with previous frames.", exc)
        model_used = image_provider._edit_model
    else:
        pose1 = await image_provider.generate_image(
            ImageGenerationRequest(
                prompt=base_prompt,
                width=width,
                height=height,
                aspect_ratio=f"{width}:{height}",
            )
        )
        frame_bytes.append(pose1.data)
        model_used = pose1.model

    gif_bytes = await stitch_frames_to_gif(
        frame_bytes,
        width=width,
        height=height,
        total_duration_sec=shot_duration_sec,
    )
    return gif_bytes, model_used


async def generate_video_reel(
    db: AsyncSession,
    *,
    image_provider: ImageProvider,
    storage: MediaStorage,
    llm: LLMProvider | None,
    story_id: uuid.UUID,
    payload: VideoReelGenerateRequest,
    owner_id: str,
    owner_email: str | None = None,
) -> VideoReelPlanResponse:
    """Free Plan ($0): Generate synced consistent-character animated GIF shots from audio_timeline."""
    if not is_ffmpeg_available():
        raise MediaConfigurationError(
            "Animated GIF generation requires ffmpeg on the server. Rebuild Docker backend to enable it."
        )

    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    episodes = await scripts_service.list_episodes(db, story.id)
    characters = await characters_service.list_characters(
        db,
        owner_id=owner_id,
        story_id=story.id,
    )

    exact_sync = bool(story.audio_timeline)
    full_timeline = (
        list(story.audio_timeline)
        if exact_sync and story.audio_timeline
        else build_fallback_timeline(story, episodes)
    )
    # Free Plan enforces a continuous 1-3 minute (<= 180s) flow so shots never repeat!
    timeline, capped_duration, was_capped = filter_timeline_for_free_plan(
        full_timeline,
        max_duration_seconds=FREE_PLAN_MAX_VIDEO_SECONDS,
        episode_number=payload.episode_number,
    )
    shots = group_timeline_into_shots(
        timeline,
        target_shot_seconds=payload.target_shot_seconds,
        max_shots=payload.max_shots,
        total_audio_duration=capped_duration,
    )
    if not shots:
        raise DomainValidationError("Story has no scenes or text to animate yet.")

    shots = await plan_shot_motion_prompts(
        story=story,
        shots=shots,
        characters=characters,
        visual_style=payload.visual_style,
        poses_per_shot=payload.poses_per_shot,
        llm=llm,
        episodes=episodes,
    )

    width, height = get_generation_dims(payload.aspect_ratio)
    job = await jobs_service.create_running_job(
        db,
        job_type=JobType.VIDEO_GENERATION,
        provider=image_provider.provider_name,
        story_id=story.id,
        owner_id=owner_id,
        owner_email=owner_email,
        payload={
            "mode": "free_gif_video_continuous",
            "aspect_ratio": payload.aspect_ratio,
            "shot_count": len(shots),
            "target_shot_seconds": payload.target_shot_seconds,
            "poses_per_shot": payload.poses_per_shot,
            "episode_number": payload.episode_number,
            "capped_to_free_limit": was_capped,
        },
    )

    sem = asyncio.Semaphore(4)
    failures: list[str] = []
    model_used = image_provider.model_name
    portrait_cache: dict[str, bytes | None] = {}

    async def _build_shot(shot: dict) -> None:
        nonlocal model_used
        async with sem:
            try:
                matched_char = _match_character_for_shot(shot, characters)
                ref_portrait = (
                    await _load_character_portrait_bytes(matched_char, portrait_cache)
                    if matched_char is not None
                    else None
                )
                gif_bytes, used = await _generate_shot_gif_bytes(
                    image_provider,
                    base_prompt=str(shot["base_prompt"]),
                    pose_edits=list(shot["pose_edits"]),
                    width=width,
                    height=height,
                    shot_duration_sec=float(shot.get("duration_sec") or payload.target_shot_seconds),
                    reference_portrait_bytes=ref_portrait,
                )
                model_used = used
                storage_path = f"stories/{story.id}/clips/shot-{int(shot['shot_number']):02d}.gif"
                url = _with_cache_bust(
                    await storage.upload_bytes(
                        path=storage_path,
                        data=gif_bytes,
                        content_type="image/gif",
                    )
                )
                shot["gif_url"] = url
            except Exception as exc:
                failures.append(f"Shot {shot['shot_number']}: {exc}")

    try:
        await asyncio.gather(*[_build_shot(s) for s in shots])
    except Exception as exc:
        await jobs_service.fail_job(db, job, error_message=str(exc))
        await db.commit()
        raise

    total_dur = round(float(capped_duration or shots[-1]["end_sec"]), 2)
    plan = {
        "aspect_ratio": payload.aspect_ratio,
        "visual_style": payload.visual_style,
        "poses_per_shot": payload.poses_per_shot,
        "target_shot_seconds": payload.target_shot_seconds,
        "episode_number": payload.episode_number,
        "capped_to_free_limit": was_capped,
        "exact_sync": exact_sync,
        "total_duration_seconds": total_dur,
        "shots": shots,
        "timeline": timeline,
        "provider": image_provider.provider_name,
        "model": model_used,
    }
    story.video_reel_plan = plan
    await db.flush()

    await jobs_service.complete_job(
        db,
        job,
        result={
            "shot_count": len(shots),
            "generated": sum(1 for s in shots if s.get("gif_url")),
            "failures": len(failures),
            "exact_sync": exact_sync,
            "capped_to_free_limit": was_capped,
            "model": model_used,
        },
    )

    return VideoReelPlanResponse(
        story_id=story.id,
        aspect_ratio=payload.aspect_ratio,
        visual_style=payload.visual_style,
        poses_per_shot=payload.poses_per_shot,
        target_shot_seconds=payload.target_shot_seconds,
        episode_number=payload.episode_number,
        capped_to_free_limit=was_capped,
        exact_sync=exact_sync,
        total_duration_seconds=total_dur,
        shots=[VideoReelShotResponse.model_validate(s) for s in shots],
        timeline=[AudioTimelineBeatResponse.model_validate(b) for b in timeline],
        video_url=story.video_url,
        provider=image_provider.provider_name,
        model=model_used,
        failures=failures,
    )


async def regenerate_video_reel_shot(
    db: AsyncSession,
    *,
    image_provider: ImageProvider,
    storage: MediaStorage,
    story_id: uuid.UUID,
    shot_number: int,
    payload: VideoReelShotRegenerateRequest,
    owner_id: str,
) -> VideoReelPlanResponse:
    """Regenerate the animated GIF for a single shot."""
    if not is_ffmpeg_available():
        raise MediaConfigurationError("Animated GIF generation requires ffmpeg.")
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    plan = dict(story.video_reel_plan or {})
    shots = [dict(s) for s in (plan.get("shots") or [])]
    target = next((s for s in shots if int(s.get("shot_number") or 0) == shot_number), None)
    if target is None:
        raise DomainValidationError(f"Video shot {shot_number} not found.")

    aspect_ratio = str(plan.get("aspect_ratio") or "9:16")
    width, height = get_generation_dims(aspect_ratio)
    base_prompt = (
        payload.base_prompt.strip()
        if payload.base_prompt and payload.base_prompt.strip()
        else str(target["base_prompt"])
    )
    edits = list(target.get("pose_edits") or [])[: max(1, payload.poses_per_shot - 1)]
    if not edits:
        edits = [
            "Keep the exact same character, clothes, background, and art style. Animate forward in motion."
        ]

    gif_bytes, model_used = await _generate_shot_gif_bytes(
        image_provider,
        base_prompt=base_prompt,
        pose_edits=edits,
        width=width,
        height=height,
        shot_duration_sec=float(target.get("duration_sec") or 4.5),
    )
    storage_path = f"stories/{story.id}/clips/shot-{shot_number:02d}.gif"
    url = _with_cache_bust(
        await storage.upload_bytes(
            path=storage_path,
            data=gif_bytes,
            content_type="image/gif",
        )
    )
    target["base_prompt"] = base_prompt
    target["gif_url"] = url
    plan["shots"] = shots
    plan["model"] = model_used
    story.video_reel_plan = plan
    await db.flush()

    return VideoReelPlanResponse(
        story_id=story.id,
        aspect_ratio=plan.get("aspect_ratio") or "9:16",
        visual_style=plan.get("visual_style") or "2d_anime",
        poses_per_shot=int(plan.get("poses_per_shot") or 2),
        exact_sync=bool(plan.get("exact_sync", False)),
        total_duration_seconds=float(plan.get("total_duration_seconds") or 0.0),
        shots=[VideoReelShotResponse.model_validate(s) for s in shots],
        timeline=[AudioTimelineBeatResponse.model_validate(b) for b in (plan.get("timeline") or [])],
        video_url=story.video_url,
        provider=str(plan.get("provider") or image_provider.provider_name),
        model=model_used,
    )


async def render_story_video_mp4(
    db: AsyncSession,
    *,
    storage: MediaStorage,
    story_id: uuid.UUID,
    payload: VideoRenderRequest,
    owner_id: str,
    owner_email: str | None = None,
) -> VideoRenderResponse:
    """Stitch all animated GIF/MP4 shots + exact subtitles + exact voice/SFX MP3 -> final H.264 MP4.

    On Vercel (no local ffmpeg), automatically queues a remote `stitch_job` on the
    headless Kaggle worker so final MP4 rendering works 100% in production for $0.
    """
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    top_plan = dict(story.video_reel_plan or {})
    target_bucket = (
        payload.style_bucket
        if payload.style_bucket in {"2d", "3d"}
        else _reel_bucket(top_plan)
    )
    plan = _get_bucket_plan(top_plan, target_bucket) or dict(top_plan)
    shots = [dict(s) for s in (plan.get("shots") or [])]
    ready_shots = [s for s in shots if s.get("clip_url") or s.get("gif_url")]
    if not ready_shots:
        raise DomainValidationError(
            "Generate video clips (or animated GIF shots) first before rendering the final MP4 video."
        )

    aspect_ratio: VideoAspectRatio = payload.aspect_ratio or plan.get("aspect_ratio") or "9:16"
    total_dur = round(sum(float(s.get("duration_sec") or 4.5) for s in ready_shots), 2)

    if not is_ffmpeg_available():
        await _refresh_worker_heartbeat(db)
        gh_ready = is_github_stitch_configured(settings)
        kaggle_ready = is_kaggle_auto_start_configured(settings) or _is_headless_worker_recent()
        if not gh_ready and not kaggle_ready:
            raise MediaConfigurationError(
                "No local ffmpeg binary found (Vercel serverless) and neither GitHub Actions stitching "
                "nor headless Kaggle stitching is configured. Set GITHUB_STITCH_TOKEN + GITHUB_STITCH_REPO "
                "(recommended) or KAGGLE_USERNAME, KAGGLE_KEY, KAGGLE_KERNEL_SLUG, and GPU_WORKER_SECRET."
            )
        is_partial = len(ready_shots) < len(shots)
        target_label = "GitHub Actions CPU worker" if gh_ready else "headless Kaggle worker"
        stitch_label = (
            f"Queued partial MP4 stitch ({len(ready_shots)}/{len(shots)} clips) on {target_label}."
            if is_partial
            else f"Queued final MP4 stitch on {target_label} (runs ffmpeg off-GPU — safe to close tab)."
        )
        new_plan = {
            **plan,
            "stitch_status": "pending",
            "stitch_aspect_ratio": aspect_ratio,
            "stitch_include_subtitles": payload.include_subtitles,
            "stitch_retries": 0,
            "worker_priority_at": datetime.now(UTC).isoformat(),
            "pipeline_status": "stitching",
            "status_message": stitch_label,
        }
        story.video_reel_plan = _save_bucket_plan(top_plan, target_bucket, new_plan)
        await db.flush()
        if gh_ready:
            ok, msg = await trigger_github_stitch_workflow(settings, story_id=str(story.id))
            if not ok and kaggle_ready and not _is_headless_worker_recent():
                logger.warning("GitHub stitch trigger failed (%s); falling back to Kaggle.", msg)
                await trigger_kaggle_kernel(settings)
        elif not _is_headless_worker_recent() and is_kaggle_auto_start_configured(settings):
            await trigger_kaggle_kernel(settings)
        return VideoRenderResponse(
            job_id=story.id,
            story_id=story.id,
            video_url="",
            duration_seconds=total_dur,
            aspect_ratio=aspect_ratio,
            shot_count=len(ready_shots),
            status="queued_remote_stitch",
            message=new_plan["status_message"],
        )

    # Use the sliced plan timeline so burned subtitles match the 1-5 min Free Plan video!
    timeline = list(plan.get("timeline") or story.audio_timeline or [])

    job = await jobs_service.create_running_job(
        db,
        job_type=JobType.VIDEO_GENERATION,
        provider="ffmpeg",
        story_id=story.id,
        owner_id=owner_id,
        owner_email=owner_email,
        payload={
            "mode": "mp4_render",
            "aspect_ratio": aspect_ratio,
            "shot_count": len(ready_shots),
            "include_subtitles": payload.include_subtitles,
        },
    )

    try:
        shot_clips: list[tuple[bytes, float, str]] = []
        for s in ready_shots:
            src_url = str(s["clip_url"]) if s.get("clip_url") else str(s["gif_url"])
            ext = "mp4" if s.get("clip_url") else "gif"
            clip_bytes = await _read_media_bytes(src_url)
            shot_clips.append((clip_bytes, float(s.get("duration_sec") or 4.5), ext))

        audio_bytes = None
        audio_start_sec = 0.0
        ep_num = plan.get("episode_number")
        if ep_num is not None:
            episodes = await scripts_service.list_episodes(db, story.id)
            target_ep = next((e for e in episodes if e.episode_number == int(ep_num)), None)
            if target_ep and target_ep.audio_url:
                audio_bytes = await _read_media_bytes(target_ep.audio_url)
            elif story.audio_url:
                audio_bytes = await _read_media_bytes(story.audio_url)
                match_beat = next(
                    (b for b in (story.audio_timeline or []) if int(b.get("episode_number") or 1) == int(ep_num)),
                    None,
                )
                if match_beat:
                    audio_start_sec = float(match_beat.get("start_sec") or 0.0)
        elif story.audio_url:
            audio_bytes = await _read_media_bytes(story.audio_url)

        mp4_bytes = await render_full_mp4(
            shot_clips=shot_clips,
            audio_bytes=audio_bytes,
            timeline=timeline,
            aspect_ratio=aspect_ratio,
            include_subtitles=payload.include_subtitles,
            audio_start_sec=audio_start_sec,
            clip_meta=[
                {"speaker": str(s.get("speaker") or ""), "caption": str(s.get("caption") or "")}
                for s in ready_shots
            ],
        )
        storage_bucket_name = _reel_bucket(plan)
        ep_tag = plan.get("episode_number")
        storage_path = (
            f"stories/{story.id}/episodes/{int(ep_tag)}/video/final-{storage_bucket_name}.mp4"
            if ep_tag is not None and int(story.episode_count or 1) > 1
            else f"stories/{story.id}/video/final-{storage_bucket_name}.mp4"
        )
        public_url = _with_cache_bust(
            await storage.upload_bytes(
                path=storage_path,
                data=mp4_bytes,
                content_type="video/mp4",
            )
        )
    except Exception as exc:
        await jobs_service.fail_job(db, job, error_message=str(exc))
        await db.commit()
        raise

    story.video_url = public_url
    story.video_reel_plan = _with_preserved_variants(
        dict(story.video_reel_plan or {}),
        dict(story.video_reel_plan or {}),
        existing_video_url=public_url,
        new_video_url=public_url,
    )
    total_dur = round(sum(d for _b, d, _e in shot_clips), 2)
    await db.flush()
    await _on_video_stitch_completed(db, story, public_url)

    await jobs_service.complete_job(
        db,
        job,
        result={"video_url": public_url, "duration_seconds": total_dur, "shot_count": len(shot_clips)},
    )
    return VideoRenderResponse(
        job_id=job.id,
        story_id=story.id,
        video_url=public_url,
        duration_seconds=total_dur,
        aspect_ratio=aspect_ratio,
        shot_count=len(shot_clips),
    )


def _is_zsky_configured(app_settings=settings) -> bool:
    return bool(app_settings.zsky_api_key.strip() or app_settings.zsky_mcp_token.strip())


def _zsky_mode(app_settings=settings) -> str | None:
    if app_settings.zsky_api_key.strip():
        return "api_key"
    if app_settings.zsky_mcp_token.strip():
        return "mcp"
    return None


async def get_gpu_worker_status(
    *,
    video_provider: VideoProvider,
    db: AsyncSession | None = None,
) -> GPUWorkerStatusResponse:
    """Return unified status for Agnes AI -> ZSky AI -> headless Kaggle Wan 1.3B worker."""
    await _refresh_worker_heartbeat(db)
    agnes_configured = bool(settings.agnes_api_key.strip())
    zsky_configured = _is_zsky_configured(settings)
    zsky_mode = _zsky_mode(settings)
    kaggle_configured = is_kaggle_auto_start_configured(settings)
    headless_online = _is_headless_worker_recent()
    heartbeat_at = (
        str(_WORKER_HEARTBEAT["at"]) if isinstance(_WORKER_HEARTBEAT.get("at"), str) else None
    )
    kaggle_status: str | None = None
    kaggle_failure: str | None = None
    if kaggle_configured:
        kaggle_status, kaggle_failure = await get_kaggle_kernel_status(settings)

    if isinstance(video_provider, AgnesVideoProvider) and agnes_configured:
        wait_mins = max(1, int(settings.agnes_max_queue_wait_seconds // 60))
        return GPUWorkerStatusResponse(
            configured=True,
            online=True,
            provider="agnes",
            model=video_provider.model_name,
            gpu_name=f"Agnes Cloud (720P · 12s · ≤{wait_mins}m wait before failover)",
            queue_size=0,
            agnes_configured=True,
            zsky_configured=zsky_configured,
            zsky_mode=zsky_mode,
            kaggle_configured=kaggle_configured,
            kaggle_headless_online=headless_online,
            kaggle_kernel_status=kaggle_status,
            kaggle_failure_message=kaggle_failure,
            worker_mode="agnes_async",
            last_heartbeat_at=heartbeat_at,
            **_worker_lane_fields(),
        )

    if isinstance(video_provider, ZSkyVideoProvider) and zsky_configured:
        return GPUWorkerStatusResponse(
            configured=True,
            online=True,
            provider="zsky",
            model=video_provider.model_name,
            gpu_name=f"ZSky AI Cloud (720P · 5s · synced audio · {zsky_mode})",
            queue_size=0,
            agnes_configured=agnes_configured,
            zsky_configured=True,
            zsky_mode=zsky_mode,
            kaggle_configured=kaggle_configured,
            kaggle_headless_online=headless_online,
            kaggle_kernel_status=kaggle_status,
            kaggle_failure_message=kaggle_failure,
            worker_mode=f"zsky_{zsky_mode}",
            last_heartbeat_at=heartbeat_at,
            **_worker_lane_fields(),
        )

    if headless_online:
        return GPUWorkerStatusResponse(
            configured=True,
            online=True,
            provider="selfhost_gpu",
            model=str(_WORKER_HEARTBEAT.get("model") or settings.gpu_worker_model),
            gpu_name=str(_WORKER_HEARTBEAT.get("gpu_name") or "Kaggle GPU"),
            queue_size=int(_WORKER_HEARTBEAT.get("queue_size") or 0),
            agnes_configured=agnes_configured,
            zsky_configured=zsky_configured,
            zsky_mode=zsky_mode,
            kaggle_configured=kaggle_configured,
            kaggle_headless_online=True,
            kaggle_kernel_status=kaggle_status,
            kaggle_failure_message=kaggle_failure,
            worker_mode="kaggle_headless",
            last_heartbeat_at=heartbeat_at,
            **_worker_lane_fields(),
        )

    health = await video_provider.check_health()
    if not health.online and kaggle_configured:
        return GPUWorkerStatusResponse(
            configured=True,
            online=True,
            provider="selfhost_gpu",
            model=settings.gpu_worker_model,
            gpu_name="Kaggle Auto-Start (T4 x2 · headless)",
            queue_size=0,
            error=kaggle_failure,
            agnes_configured=agnes_configured,
            zsky_configured=zsky_configured,
            zsky_mode=zsky_mode,
            kaggle_configured=True,
            kaggle_headless_online=False,
            kaggle_kernel_status=kaggle_status,
            kaggle_failure_message=kaggle_failure,
            worker_mode="kaggle_autostart",
            last_heartbeat_at=heartbeat_at,
            **_worker_lane_fields(),
        )

    return GPUWorkerStatusResponse(
        configured=health.configured or agnes_configured or zsky_configured or kaggle_configured,
        online=health.online or zsky_configured,
        provider=health.provider,
        model=health.model,
        gpu_name=health.gpu_name,
        queue_size=health.queue_size,
        error=health.error or kaggle_failure,
        agnes_configured=agnes_configured,
        zsky_configured=zsky_configured,
        zsky_mode=zsky_mode,
        kaggle_configured=kaggle_configured,
        kaggle_headless_online=headless_online,
        kaggle_kernel_status=kaggle_status,
        kaggle_failure_message=kaggle_failure,
        worker_mode="ngrok" if health.online and health.provider == "selfhost_gpu" else settings.video_provider,
        last_heartbeat_at=heartbeat_at,
        **_worker_lane_fields(),
    )


def _clip_dims(aspect_ratio: str) -> tuple[int, int]:
    """Return fast mobile-friendly dimensions divisible by 16 for Wan2.1-1.3B CausVid."""
    if aspect_ratio == "9:16":
        return 384, 672
    if aspect_ratio == "1:1":
        return 480, 480
    return 672, 384


def _compute_pipeline_state(plan: dict[str, Any]) -> tuple[str, str, bool]:
    """Derive human-readable pipeline_status, status_message, and can_resume from shot states."""
    shots = list(plan.get("shots") or [])
    if not shots:
        return "idle", "No shots queued yet.", False
    locked = str(plan.get("locked_provider") or plan.get("provider") or "selfhost_gpu")
    model = str(plan.get("locked_model") or plan.get("model") or "")
    total = len(shots)
    done = sum(1 for s in shots if s.get("clip_url") or s.get("gif_url"))
    active = sum(1 for s in shots if s.get("status") in {"queued", "running"})
    pending = sum(1 for s in shots if (s.get("status") or "pending") == "pending")
    failed = sum(1 for s in shots if s.get("status") == "failed")

    if done == total:
        if plan.get("rendered_video_url"):
            return "completed", f"All {total} clips ready and rendered to MP4 ({model}).", False
        if plan.get("stitch_status") in {"pending", "running"}:
            return (
                "stitching",
                "All clips finished! Stitching final H.264 .MP4 with audio & subtitles on headless Kaggle worker…",
                False,
            )
        return "ready_to_render", f"All {total} clips ready on {model}! Rendering final MP4…", False

    if active > 0 or pending > 0:
        if plan.get("race_mode") or locked == "race":
            racers = list(plan.get("racers") or [])
            label = " + ".join(
                "Kaggle/Colab " + settings.gpu_worker_model if r == "selfhost_gpu" else r.title()
                for r in racers
            )
            return (
                "waiting_queue",
                f"Clip {done}/{total} ready · Racing {label} (first finished wins each shot; others cancelled automatically).",
                False,
            )
        if locked == "agnes":
            wait_mins = max(1, int(settings.agnes_max_queue_wait_seconds // 60))
            next_hop = "ZSky AI" if _is_zsky_configured(settings) else f"Kaggle {settings.gpu_worker_model}"
            return (
                "waiting_queue",
                f"Clip {done}/{total} ready · Locked to Agnes ({model}). Auto-switches entire story to {next_hop} if wait > {wait_mins} min before clip #1.",
                False,
            )
        if locked == "zsky":
            return (
                "waiting_queue",
                f"Clip {done}/{total} ready · Locked to ZSky AI ({model} · 5s 720p + synced audio). Safe to close this tab while clips render.",
                False,
            )
        if locked == "selfhost_gpu":
            return (
                "running",
                f"Clip {done}/{total} ready · Locked to Kaggle/Colab ({model}). Safe to close this tab while clips render.",
                False,
            )
        return ("running", f"Clip {done}/{total} ready · Locked to {locked}.", False)

    if failed > 0:
        return (
            "paused",
            f"Paused with {done}/{total} clips saved and {failed} failed on {model}. Click Resume to retry on the SAME model (keeps consistent art style).",
            True,
        )
    return "idle", f"{done}/{total} clips ready.", False


def _to_video_plan_response(
    story: Story,
    plan: dict,
    failures: list[str] | None = None,
) -> VideoReelPlanResponse:
    enriched_plan = {**plan, "rendered_video_url": story.video_url}
    computed_status, computed_msg, can_resume = _compute_pipeline_state(enriched_plan)
    pipeline_status = str(plan.get("pipeline_status") or computed_status)
    # Prefer live computed terminal/progress status over stale stored values.
    if computed_status in {"ready_to_render", "completed", "paused"}:
        pipeline_status = computed_status
    status_message = computed_msg if computed_status != "idle" else plan.get("status_message")
    return VideoReelPlanResponse(
        story_id=story.id,
        aspect_ratio=plan.get("aspect_ratio") or "16:9",
        visual_style=plan.get("visual_style") or "3d_animation",
        poses_per_shot=int(plan.get("poses_per_shot") or 1),
        target_shot_seconds=float(plan.get("target_shot_seconds") or 5.0),
        episode_number=plan.get("episode_number"),
        capped_to_free_limit=bool(plan.get("capped_to_free_limit", False)),
        exact_sync=bool(plan.get("exact_sync", False)),
        total_duration_seconds=float(plan.get("total_duration_seconds") or 0.0),
        shots=[VideoReelShotResponse.model_validate(s) for s in (plan.get("shots") or [])],
        timeline=[AudioTimelineBeatResponse.model_validate(b) for b in (plan.get("timeline") or [])],
        video_url=story.video_url,
        provider=str(plan.get("provider") or "selfhost_gpu"),
        model=str(plan.get("model") or ""),
        locked_provider=plan.get("locked_provider") or plan.get("provider"),
        locked_model=plan.get("locked_model") or plan.get("model"),
        pipeline_status=pipeline_status,
        status_message=status_message,
        next_submit_at=plan.get("next_submit_at"),
        auto_started_kaggle=bool(plan.get("auto_started_kaggle", False)),
        can_resume=can_resume,
        failures=failures or [],
        variants=dict(plan.get("variants") or {}) if isinstance(plan.get("variants"), dict) else {},
    )


def _build_agnes_reference_context(
    characters: list[Character],
    limit: int = 5,
) -> tuple[tuple[str, ...], str, tuple[str, ...]]:
    """Build public portrait URLs, `<Picture N>` mapping prefix, and clean names for cast consistency."""
    urls: list[str] = []
    labels: list[str] = []
    names: list[str] = []
    for char in characters:
        url = (char.image_url or "").strip()
        if not url.startswith(("http://", "https://")):
            continue
        if "localhost" in url.lower() or "127.0.0.1" in url:
            continue
        idx = len(urls) + 1
        urls.append(url)
        names.append(char.name.strip() or f"Character {idx}")
        short_desc = (char.description or "").strip()[:60]
        if short_desc:
            labels.append(f"<Picture {idx}> is {char.name} ({short_desc})")
        else:
            labels.append(f"<Picture {idx}> is {char.name}")
        if len(urls) >= limit:
            break
    if not labels:
        return (), "", ()
    prefix = (
        "Reference cast: "
        + "; ".join(labels)
        + ". Keep each character's exact face, outfit, colors, and style consistent."
    )
    return tuple(urls), prefix, tuple(names)


def _compose_clean_video_prompt(
    base_prompt: str,
    visual_style: str,
    motion_hint: str = "",
    *,
    max_len: int = 900,
) -> str:
    """Guarantee style lock sits at token #1 and never uses 'cinematic' on 2D cartoons."""
    style = (visual_style or "comic_explainer").strip().lower()
    is_2d = style in {"comic_explainer", "2d_cartoon", "2d_anime", "storybook_2d"}
    lead = get_style_lead_tag(style)
    body = (base_prompt or "").strip()
    if body.lower().startswith(lead[:24].lower()):
        body = body[len(lead):].strip() if body.startswith(lead) else body
    if is_2d:
        for bad in ("Smooth natural cinematic video motion.", "cinematic", "photorealistic", "3D render", "CGI"):
            body = body.replace(bad, "").replace(bad.lower(), "")
    motion = (motion_hint or "").strip()
    if is_2d and motion:
        motion = motion.replace("cinematic", "smooth 2D animated").replace("Cinematic", "Smooth 2D animated")
    default_motion = "Smooth hand-drawn 2D character animation." if is_2d else "Smooth natural motion."
    combined = f"{lead} {body} {motion or default_motion}".strip()
    return " ".join(combined.split())[:max_len]


def _format_agnes_shot_prompt(
    base_prompt: str,
    motion_hint: str,
    ref_prefix: str,
    visual_style: str = "comic_explainer",
) -> str:
    """Combine `<Picture N>` cast tags with style-first scene description and motion hint."""
    parts = [p.strip() for p in (ref_prefix, _compose_clean_video_prompt(base_prompt, visual_style, motion_hint, max_len=1050)) if p and p.strip()]
    return " ".join(parts)[:1150]


def _match_character_for_shot(
    shot: dict[str, Any],
    characters: list[Character],
) -> Character | None:
    """Pick the active speaker's character (or first character named in the caption) with a portrait."""
    with_portraits = [c for c in characters if (c.image_url or "").strip()]
    if not with_portraits:
        return None
    speaker = str(shot.get("speaker") or "").strip().upper()
    if speaker and speaker not in {"NARRATOR", "VOICEOVER", "VO", "V.O."}:
        for char in with_portraits:
            if char.name.strip().upper() == speaker:
                return char
    caption_low = str(shot.get("caption") or "").lower()
    for char in with_portraits:
        name_low = char.name.strip().lower()
        if name_low and name_low in caption_low:
            return char
    return with_portraits[0]


async def _load_character_portrait_bytes(
    char: Character,
    cache: dict[str, bytes | None],
) -> bytes | None:
    """Load and cache character portrait bytes once per batch for portrait-seeded keyframes."""
    key = str(char.id)
    if key in cache:
        return cache[key]
    url = (char.image_url or "").strip()
    if not url:
        cache[key] = None
        return None
    try:
        raw = await _read_media_bytes(url)
        cache[key] = raw
        return raw
    except Exception as exc:
        logger.warning("Could not load portrait for character '%s' (%s); skipping seed.", char.name, exc)
        cache[key] = None
        return None


async def _try_generate_optional_keyframe(
    image_provider: ImageProvider,
    storage: MediaStorage,
    *,
    story_id: uuid.UUID,
    shot_number: int,
    prompt: str,
    width: int,
    height: int,
    aspect_ratio: str,
    reference_portrait_bytes: bytes | None = None,
) -> tuple[bytes | None, str | None]:
    """Best-effort portrait-seeded keyframe generation; NEVER crashes or kills a video shot on HTTP 429."""
    try:
        if isinstance(image_provider, CloudflareImageProvider):
            seeded_prompt = (
                f"Using the exact character appearance, face, outfit, and colors from the reference portrait: {prompt}"
                if reference_portrait_bytes is not None
                else prompt
            )
            try:
                kf = await image_provider.generate_pose_frame(
                    prompt=seeded_prompt,
                    width=width,
                    height=height,
                    input_image_bytes=reference_portrait_bytes,
                )
            except Exception as seed_exc:
                if reference_portrait_bytes is None:
                    raise
                logger.warning(
                    "Portrait-seeded keyframe for shot %s failed (%s); retrying unseeded (enables FLUX.1 fallback).",
                    shot_number,
                    seed_exc,
                )
                kf = await image_provider.generate_pose_frame(
                    prompt=prompt,
                    width=width,
                    height=height,
                    input_image_bytes=None,
                )
        else:
            kf = await image_provider.generate_image(
                ImageGenerationRequest(
                    prompt=prompt,
                    width=width,
                    height=height,
                    aspect_ratio=aspect_ratio,
                )
            )
        kf_path = f"stories/{story_id}/clips/keyframe-{shot_number:02d}.{kf.extension}"
        kf_url = _with_cache_bust(
            await storage.upload_bytes(
                path=kf_path,
                data=kf.data,
                content_type=kf.content_type,
            )
        )
        return kf.data, kf_url
    except Exception as exc:
        logger.warning(
            "Optional keyframe for story %s shot %s skipped (%s); falling back to T2V on same locked model.",
            story_id,
            shot_number,
            exc,
        )
        return None, None


async def _select_locked_video_provider(
    preferred: str,
    *,
    active_video_provider: VideoProvider,
) -> tuple[str, str, bool]:
    """Lock ONE video model for the entire story BEFORE shot #1 so art style never changes mid-video.

    3-step auto failover: Agnes (<=10 min wait) -> ZSky AI -> Kaggle `wan-1.3b` -> FLUX motion.
    Returns `(locked_provider_key, model_name, uses_headless_kaggle)`.
    """
    choice = preferred.strip().lower() or "auto"
    agnes_ready = bool(settings.agnes_api_key.strip())
    zsky_ready = _is_zsky_configured(settings)
    kaggle_headless = is_kaggle_auto_start_configured(settings) or _is_headless_worker_recent()
    ngrok_online = False

    if choice in {"auto", "selfhost_gpu"} and settings.gpu_worker_url.strip():
        check_prov = (
            active_video_provider
            if isinstance(active_video_provider, SelfHostGPUVideoProvider)
            else SelfHostGPUVideoProvider(settings)
        )
        h = await check_prov.check_health()
        ngrok_online = h.online

    if choice == "agnes":
        if not agnes_ready:
            raise MediaConfigurationError(
                "AGNES_API_KEY is not set. Create a free key at https://platform.agnes-ai.com and add it to backend/.env."
            )
        return "agnes", settings.agnes_video_model, False

    if choice == "zsky":
        if not zsky_ready:
            raise MediaConfigurationError(
                "ZSky AI is not configured. Run `python backend/scripts/zsky_login.py` for ZSKY_MCP_TOKEN (free OAuth), "
                "or set ZSKY_API_KEY in backend/.env."
            )
        return "zsky", ZSkyVideoProvider(settings).model_name, False

    if choice == "selfhost_gpu":
        if ngrok_online:
            return "selfhost_gpu", settings.gpu_worker_model, False
        if kaggle_headless or bool(settings.gpu_worker_secret.strip()):
            return "selfhost_gpu", settings.gpu_worker_model, True
        raise MediaConfigurationError(
            "Kaggle/Colab GPU worker is offline and GPU_WORKER_SECRET / Kaggle API keys are not set. "
            "Set GPU_WORKER_SECRET in backend env (for Colab 2D / Kaggle 3D polling)."
        )

    if choice == "flux_motion":
        return "flux_motion", settings.cloudflare_image_model, False

    # Auto waterfall (locked ONCE per story; unstarted failover: Agnes -> ZSky -> Kaggle wan-1.3b -> FLUX):
    if agnes_ready:
        return "agnes", settings.agnes_video_model, False
    if zsky_ready:
        return "zsky", ZSkyVideoProvider(settings).model_name, False
    if ngrok_online:
        return "selfhost_gpu", settings.gpu_worker_model, False
    if kaggle_headless:
        return "selfhost_gpu", settings.gpu_worker_model, True
    return "flux_motion", settings.cloudflare_image_model, False


async def _maybe_auto_render_mp4(
    db: AsyncSession,
    *,
    storage: MediaStorage,
    story: Story,
) -> None:
    """Auto-stitch H.264 MP4 locally when ffmpeg exists, or enqueue remote Kaggle stitch on Vercel."""
    plan = dict(story.video_reel_plan or {})
    shots = list(plan.get("shots") or [])
    if not shots or not all(s.get("clip_url") or s.get("gif_url") for s in shots):
        return
    if not is_ffmpeg_available():
        if plan.get("stitch_status") in {"pending", "running", "completed"}:
            return
        await _refresh_worker_heartbeat(db)
        gh_ready = is_github_stitch_configured(settings)
        kaggle_ready = is_kaggle_auto_start_configured(settings) or _is_headless_worker_recent()
        if gh_ready or kaggle_ready:
            target_label = "GitHub Actions CPU worker" if gh_ready else "headless Kaggle worker"
            story.video_reel_plan = {
                **plan,
                "stitch_status": "pending",
                "stitch_aspect_ratio": plan.get("aspect_ratio") or "16:9",
                "stitch_include_subtitles": True,
                "stitch_retries": 0,
                "pipeline_status": "stitching",
                "status_message": f"All clips ready! Queued final MP4 stitch on {target_label}.",
            }
            await db.flush()
            if gh_ready:
                ok, msg = await trigger_github_stitch_workflow(settings, story_id=str(story.id))
                if not ok and kaggle_ready and not _is_headless_worker_recent():
                    logger.warning("GitHub stitch trigger failed (%s); falling back to Kaggle.", msg)
                    await trigger_kaggle_kernel(settings)
            elif not _is_headless_worker_recent() and is_kaggle_auto_start_configured(settings):
                await trigger_kaggle_kernel(settings)
        return
    try:
        aspect_ratio: VideoAspectRatio = plan.get("aspect_ratio") or "16:9"
        timeline = list(plan.get("timeline") or story.audio_timeline or [])
        shot_clips: list[tuple[bytes, float, str]] = []
        for s in shots:
            src_url = str(s["clip_url"]) if s.get("clip_url") else str(s["gif_url"])
            ext = "mp4" if s.get("clip_url") else "gif"
            clip_bytes = await _read_media_bytes(src_url)
            shot_clips.append((clip_bytes, float(s.get("duration_sec") or 4.5), ext))

        audio_bytes = None
        audio_start_sec = 0.0
        ep_num = plan.get("episode_number")
        if ep_num is not None:
            episodes = await scripts_service.list_episodes(db, story.id)
            target_ep = next((e for e in episodes if e.episode_number == int(ep_num)), None)
            if target_ep and target_ep.audio_url:
                audio_bytes = await _read_media_bytes(target_ep.audio_url)
            elif story.audio_url:
                audio_bytes = await _read_media_bytes(story.audio_url)
                match_beat = next(
                    (b for b in (story.audio_timeline or []) if int(b.get("episode_number") or 1) == int(ep_num)),
                    None,
                )
                if match_beat:
                    audio_start_sec = float(match_beat.get("start_sec") or 0.0)
        elif story.audio_url:
            audio_bytes = await _read_media_bytes(story.audio_url)

        mp4_bytes = await render_full_mp4(
            shot_clips=shot_clips,
            audio_bytes=audio_bytes,
            timeline=timeline,
            aspect_ratio=aspect_ratio,
            include_subtitles=True,
            audio_start_sec=audio_start_sec,
            clip_meta=[
                {"speaker": str(s.get("speaker") or ""), "caption": str(s.get("caption") or "")}
                for s in shots
            ],
        )
        public_url = _with_cache_bust(
            await storage.upload_bytes(
                path=f"stories/{story.id}/video/final.mp4",
                data=mp4_bytes,
                content_type="video/mp4",
            )
        )
        story.video_url = public_url
        story.video_reel_plan = {
            **plan,
            "pipeline_status": "completed",
            "status_message": f"All {len(shots)} clips stitched into final MP4!",
        }
        await db.flush()
        await _on_video_stitch_completed(db, story, public_url)
    except Exception as exc:
        logger.warning("Auto-render MP4 skipped for story %s: %s", story.id, exc)


def _is_agnes_long_wait_error(exc: Exception) -> bool:
    """Return True when an Agnes error explicitly signals a queue wait > max wait (5 min)."""
    details = getattr(exc, "details", None)
    if isinstance(details, dict):
        raw_ra = details.get("retry_after")
        if raw_ra:
            try:
                if float(raw_ra) > settings.agnes_max_queue_wait_seconds:
                    return True
            except (TypeError, ValueError):
                pass
        code = details.get("status_code")
        if code in {402, 403, 429, 503}:
            return True
    msg = str(exc).lower()
    return any(
        tok in msg
        for tok in ("queue", "wait", "too many", "rate limit", "quota", "overloaded", "unavailable", "30", "40", "60 min")
    )


async def _switch_story_to_zsky(
    db: AsyncSession,
    *,
    story: Story,
    plan: dict[str, Any],
    reason: str,
    zsky_prov: ZSkyVideoProvider | None = None,
) -> dict[str, Any]:
    """Switch an ENTIRE unstarted story (0 finished clips) from Agnes -> ZSky AI.

    If ZSky itself fails immediately on shot #1, chains cleanly to Kaggle `wan-1.3b`.
    """
    prov = zsky_prov or ZSkyVideoProvider(settings)
    shots: list[dict[str, Any]] = [
        {
            **dict(s),
            "status": "pending",
            "external_job_id": None,
            "retry_count": 0,
            "error": None,
            "clip_url": None,
            "provider": "zsky",
        }
        for s in (plan.get("shots") or [])
    ]
    aspect_ratio = str(plan.get("aspect_ratio") or "16:9")
    next_submit_at: str | None = None
    first = shots[0] if shots else None
    if first is not None:
        motion_hint = (first.get("pose_edits") or [""])[0]
        full_prompt = f"{first.get('base_prompt', '')} {motion_hint}".strip()[:4000]
        try:
            sub = await prov.submit_clip(
                VideoClipRequest(
                    prompt=full_prompt[:1950],
                    duration_seconds=5.0,
                    aspect_ratio=aspect_ratio,
                ),
            )
            first["external_job_id"] = sub.external_job_id
            first["status"] = sub.status
            first["error"] = None
            next_submit_at = (
                datetime.now(UTC) + timedelta(seconds=settings.zsky_min_interval_seconds)
            ).isoformat()
        except Exception as z_exc:
            can_kaggle = is_kaggle_auto_start_configured(settings) or _is_headless_worker_recent()
            if can_kaggle:
                return await _switch_story_to_kaggle(
                    db,
                    story=story,
                    plan=plan,
                    reason=f"{reason} -> ZSky also failed ({str(z_exc)[:180]})",
                )
            first["status"] = "pending"
            first["error"] = str(z_exc)[:300]
            next_submit_at = (datetime.now(UTC) + timedelta(seconds=30)).isoformat()

    new_plan: dict[str, Any] = {
        **plan,
        "shots": shots,
        "provider": "zsky",
        "model": prov.model_name,
        "locked_provider": "zsky",
        "locked_model": prov.model_name,
        "headless_kaggle": False,
        "next_submit_at": next_submit_at,
        "agnes_fallback_reason": reason[:400],
        "pipeline_status": "waiting_queue",
        "status_message": f"Switched entire story to ZSky AI ({prov.model_name}): {reason[:180]}.",
    }
    story.video_reel_plan = new_plan
    await db.flush()
    logger.warning("Story %s switched Agnes -> ZSky AI: %s", story.id, reason[:250])
    return new_plan


async def _switch_story_to_kaggle(
    db: AsyncSession,
    *,
    story: Story,
    plan: dict[str, Any],
    reason: str,
) -> dict[str, Any]:
    """Switch an ENTIRE unstarted story (0 finished clips) -> headless Kaggle `wan-1.3b`.

    Preserves 100% single-model art style across every clip of the episode.
    """
    model_name = settings.gpu_worker_model
    shots = [
        {
            **dict(s),
            "status": "pending",
            "external_job_id": None,
            "retry_count": 0,
            "error": None,
            "clip_url": None,
            "provider": "selfhost_gpu",
        }
        for s in (plan.get("shots") or [])
    ]
    auto_started = False
    trigger_msg = ""
    await _refresh_worker_heartbeat(db)
    if not _is_headless_worker_recent() and is_kaggle_auto_start_configured(settings):
        auto_started, trigger_msg = await trigger_kaggle_kernel(settings)
    kaggle_note = (
        f"Started headless Kaggle {model_name} worker ({trigger_msg})."
        if auto_started
        else f"Queued for Kaggle {model_name} worker{f' ({trigger_msg})' if trigger_msg else ''}."
    )
    new_plan: dict[str, Any] = {
        **plan,
        "shots": shots,
        "provider": "selfhost_gpu",
        "model": model_name,
        "locked_provider": "selfhost_gpu",
        "locked_model": model_name,
        "headless_kaggle": True,
        "auto_started_kaggle": auto_started,
        "kaggle_last_triggered_at": datetime.now(UTC).isoformat() if auto_started else plan.get("kaggle_last_triggered_at"),
        "next_submit_at": None,
        "agnes_fallback_reason": reason[:400],
        "pipeline_status": "running",
        "status_message": f"Switched entire story to Kaggle {model_name} ({reason[:180]}). {kaggle_note}",
    }
    story.video_reel_plan = new_plan
    await db.flush()
    logger.warning("Story %s switched -> Kaggle %s: %s", story.id, model_name, reason[:250])
    return new_plan


def _get_available_racers(app_settings: Settings = settings) -> list[str]:
    """Return configured video racers (Kaggle & Colab stay ONE unified `selfhost_gpu` pool)."""
    racers: list[str] = []
    if app_settings.agnes_api_key.strip():
        racers.append("agnes")
    if _is_zsky_configured(app_settings):
        racers.append("zsky")
    if is_kaggle_auto_start_configured(app_settings) or _is_headless_worker_recent():
        racers.append("selfhost_gpu")
    return racers


def _win_race_shot(
    shot: dict[str, Any],
    *,
    winner: str,
    model: str,
    clip_url: str,
    output_url: str | None = None,
) -> None:
    """Record the winning provider on a shot and mark all competing attempts `cancelled`."""
    shot["clip_url"] = clip_url
    shot["status"] = "completed"
    shot["provider"] = winner
    shot["winner_provider"] = winner
    shot["model"] = model
    if output_url:
        shot["output_url"] = output_url
    shot["error"] = None
    attempts = dict(shot.get("attempts") or {})
    for key, raw_att in list(attempts.items()):
        att = dict(raw_att) if isinstance(raw_att, dict) else {}
        if key == winner:
            att["status"] = "completed"
            att["error"] = None
        elif att.get("status") not in {"completed"}:
            att["status"] = "cancelled"
        attempts[key] = att
    shot["attempts"] = attempts


def _pick_next_shot_for_racer(
    shots: list[dict[str, Any]],
    racer: str,
) -> dict[str, Any] | None:
    """Pick earliest incomplete shot without an active/already-failed attempt for `racer`."""
    for s in shots:
        if s.get("clip_url") or s.get("gif_url"):
            continue
        att = (s.get("attempts") or {}).get(racer) or {}
        if att.get("status") in {"queued", "running", "completed", "cancelled", "failed"}:
            continue
        return s
    # If all incomplete shots already failed once on this racer, retry the earliest incomplete shot.
    for s in shots:
        if s.get("clip_url") or s.get("gif_url"):
            continue
        att = (s.get("attempts") or {}).get(racer) or {}
        if att.get("status") in {"queued", "running", "completed", "cancelled"}:
            continue
        return s
    return None


async def _submit_race_attempt_for_provider(
    *,
    shot: dict[str, Any],
    racer: str,
    plan: dict[str, Any],
    agnes_prov: AgnesVideoProvider,
    zsky_prov: ZSkyVideoProvider,
) -> tuple[bool, str | None]:
    """Submit a single non-blocking race attempt on `agnes` or `zsky`."""
    aspect_ratio = str(plan.get("aspect_ratio") or "16:9")
    motion_hint = (shot.get("pose_edits") or [""])[0]
    attempts: dict[str, Any] = dict(shot.get("attempts") or {})
    att: dict[str, Any] = dict(attempts.get(racer) or {})
    now_iso = datetime.now(UTC).isoformat()

    try:
        if racer == "agnes":
            ref_urls = tuple(str(u) for u in (plan.get("reference_image_urls") or [])[:5])
            ref_prefix = str(plan.get("reference_cast_prefix") or "")
            prompt = _format_agnes_shot_prompt(str(shot.get("base_prompt", "")), motion_hint, ref_prefix)
            sub = await agnes_prov.submit_clip(
                VideoClipRequest(
                    prompt=prompt,
                    width=1280 if aspect_ratio == "16:9" else 720,
                    height=720 if aspect_ratio == "16:9" else 1280,
                    duration_seconds=max(4.0, min(12.0, float(shot.get("duration_sec") or 5.0))),
                    aspect_ratio=aspect_ratio,
                    reference_image_urls=ref_urls,
                )
            )
        elif racer == "zsky":
            prompt = f"{shot.get('base_prompt', '')} {motion_hint}".strip()[:1950]
            sub = await zsky_prov.submit_clip(
                VideoClipRequest(
                    prompt=prompt,
                    duration_seconds=5.0,
                    aspect_ratio=aspect_ratio,
                )
            )
        else:
            return False, None

        att.update(
            {
                "status": sub.status,
                "external_job_id": sub.external_job_id,
                "model": sub.model,
                "submitted_at": now_iso,
                "error": None,
            }
        )
        attempts[racer] = att
        shot["attempts"] = attempts
        if shot.get("status") == "pending":
            shot["status"] = "queued"
        return True, None
    except Exception as exc:
        err_msg = str(exc)[:280]
        att.update({"status": "failed", "error": err_msg, "submitted_at": now_iso})
        attempts[racer] = att
        shot["attempts"] = attempts
        return False, f"{racer} shot {shot.get('shot_number')}: {err_msg}"


async def _advance_race_plan(
    db: AsyncSession,
    *,
    story: Story,
    storage: MediaStorage,
    agnes_prov: AgnesVideoProvider,
    zsky_prov: ZSkyVideoProvider,
) -> tuple[dict[str, Any], bool, list[str]]:
    """Advance a first-wins multi-provider race across Agnes, ZSky, and Kaggle/Colab `wan-1.3b`."""
    plan = dict(story.video_reel_plan or {})
    shots: list[dict[str, Any]] = [dict(s) for s in (plan.get("shots") or [])]
    racers = list(plan.get("racers") or _get_available_racers(settings))
    failures: list[str] = []
    changed = False
    now = datetime.now(UTC)

    # 1. Poll active Agnes & ZSky attempts across every unfinished shot; first to finish WINS!
    active_by_racer: dict[str, bool] = {"agnes": False, "zsky": False}
    for shot in shots:
        if shot.get("clip_url") or shot.get("gif_url"):
            continue
        attempts: dict[str, Any] = dict(shot.get("attempts") or {})
        won_this_poll = False
        for racer in ("agnes", "zsky"):
            if racer not in racers or won_this_poll:
                continue
            att = dict(attempts.get(racer) or {})
            ext_id = att.get("external_job_id")
            if not ext_id or att.get("status") not in {"queued", "running"}:
                continue
            prov = agnes_prov if racer == "agnes" else zsky_prov
            try:
                st = await prov.get_status(str(ext_id))
                if st.status == "completed":
                    mp4_bytes = await prov.download_clip(str(ext_id), output_url=st.output_url)
                    clip_path = f"stories/{story.id}/clips/shot-{int(shot['shot_number']):02d}.mp4"
                    clip_url = _with_cache_bust(
                        await storage.upload_bytes(path=clip_path, data=mp4_bytes, content_type="video/mp4")
                    )
                    _win_race_shot(
                        shot,
                        winner=racer,
                        model=prov.model_name,
                        clip_url=clip_url,
                        output_url=st.output_url,
                    )
                    won_this_poll = True
                    changed = True
                    logger.info(
                        "Race shot %s on story %s WON by %s (%s) — other attempts cancelled.",
                        shot.get("shot_number"),
                        story.id,
                        racer,
                        prov.model_name,
                    )
                elif st.status == "failed":
                    att["status"] = "failed"
                    att["error"] = st.error or f"{racer} failed."
                    attempts[racer] = att
                    shot["attempts"] = attempts
                    changed = True
                else:
                    active_by_racer[racer] = True
                    if st.status != att.get("status"):
                        att["status"] = st.status
                        attempts[racer] = att
                        shot["attempts"] = attempts
                        changed = True
            except Exception as exc:
                active_by_racer[racer] = True
                failures.append(f"{racer} shot {shot.get('shot_number')} poll notice: {exc}")

    # 2. Keep Agnes & ZSky busy on the earliest remaining incomplete shot when pacing allows.
    for racer, key_due, min_gap, err_gap in (
        ("agnes", "agnes_next_submit_at", settings.agnes_min_interval_seconds, 60),
        ("zsky", "zsky_next_submit_at", settings.zsky_min_interval_seconds, 20),
    ):
        if racer not in racers or active_by_racer.get(racer):
            continue
        due_raw = plan.get(key_due)
        can_submit = True
        if isinstance(due_raw, str) and due_raw:
            try:
                due_dt = datetime.fromisoformat(due_raw)
                if due_dt.tzinfo is None:
                    due_dt = due_dt.replace(tzinfo=UTC)
                can_submit = now >= due_dt
            except ValueError:
                can_submit = True
        if not can_submit:
            continue
        next_shot = _pick_next_shot_for_racer(shots, racer)
        if next_shot is None:
            continue
        ok, err_msg = await _submit_race_attempt_for_provider(
            shot=next_shot,
            racer=racer,
            plan=plan,
            agnes_prov=agnes_prov,
            zsky_prov=zsky_prov,
        )
        # Back off 10 min on auth failure (401/403) so logs don't get spammed every 20s.
        is_auth_fail = bool(err_msg and ("401" in err_msg or "403" in err_msg or "unauthorized" in err_msg.lower()))
        wait_sec = min_gap if ok else (600 if is_auth_fail else err_gap)
        plan[key_due] = (now + timedelta(seconds=wait_sec)).isoformat()
        if err_msg:
            failures.append(err_msg)
        changed = True

    if changed:
        new_plan = {**plan, "shots": shots}
        story.video_reel_plan = new_plan
        await db.flush()
        plan = new_plan
        if all(s.get("clip_url") or s.get("gif_url") for s in shots) and not story.video_url:
            await _maybe_auto_render_mp4(db, storage=storage, story=story)
            plan = dict(story.video_reel_plan or plan)
    return plan, changed, failures


_REEL_STYLES_2D = {"comic_explainer", "2d_cartoon", "2d_anime", "storybook_2d"}


def _reel_bucket(style_or_plan: str | dict[str, Any] | None) -> str:
    """Return `'2d'` or `'3d'` for a visual style string or video reel plan dict."""
    if isinstance(style_or_plan, dict):
        raw = str(style_or_plan.get("visual_style") or "comic_explainer")
    else:
        raw = str(style_or_plan or "comic_explainer")
    return "2d" if raw.strip().lower() in _REEL_STYLES_2D else "3d"


def _strip_variants(plan: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in plan.items() if k != "variants"}


def _with_preserved_variants(
    existing_plan: dict[str, Any] | None,
    new_plan: dict[str, Any],
    *,
    existing_video_url: str | None = None,
    new_video_url: str | None = None,
) -> dict[str, Any]:
    """Keep both `variants['2d']` and `variants['3d']` snapshots inside `video_reel_plan` JSONB."""
    variants: dict[str, Any] = {}
    if isinstance(existing_plan, dict):
        raw_variants = existing_plan.get("variants")
        if isinstance(raw_variants, dict):
            for k in ("2d", "3d"):
                if isinstance(raw_variants.get(k), dict):
                    variants[k] = _strip_variants(dict(raw_variants[k]))
        if existing_plan.get("shots") or existing_video_url or existing_plan.get("video_url"):
            old_bucket = _reel_bucket(existing_plan)
            old_snap = _strip_variants(dict(existing_plan))
            if existing_video_url:
                old_snap["video_url"] = existing_video_url
            variants[old_bucket] = old_snap

    new_bucket = _reel_bucket(new_plan)
    new_snap = _strip_variants(dict(new_plan))
    if new_video_url:
        new_snap["video_url"] = new_video_url
    variants[new_bucket] = new_snap

    merged = dict(new_plan)
    merged["variants"] = variants
    if new_video_url:
        merged["video_url"] = new_video_url
    return merged


async def submit_ai_video_shots(
    db: AsyncSession,
    *,
    video_provider: VideoProvider,
    image_provider: ImageProvider,
    storage: MediaStorage,
    llm: LLMProvider | None,
    story_id: uuid.UUID,
    payload: AIVideoSubmitRequest,
    owner_id: str,
    owner_email: str | None = None,
) -> VideoReelPlanResponse:
    """Launch video generation — in `auto` mode, RACES all configured providers per shot!

    - `auto` with 2+ configured providers (Agnes / ZSky / Kaggle+Colab `wan-1.3b`):
      first provider to finish each shot WINS and cancels all other attempts on that shot.
      Kaggle and Colab stay ONE unified `selfhost_gpu` pool so notebooks never fight each other.
    - Explicit provider (`agnes`, `zsky`, `selfhost_gpu`, `flux_motion`): runs single-provider mode.
    """
    await _refresh_worker_heartbeat(db)
    choice = payload.preferred_provider.strip().lower() or "auto"
    auto_racers = _get_available_racers(settings) if choice == "auto" else []
    use_race_mode = choice == "auto" and len(auto_racers) >= 2

    if not use_race_mode:
        locked_provider, locked_model, use_headless_kaggle = await _select_locked_video_provider(
            payload.preferred_provider,
            active_video_provider=video_provider,
        )
    else:
        locked_provider = "race"
        model_parts: list[str] = []
        for r in auto_racers:
            if r == "agnes":
                model_parts.append(settings.agnes_video_model)
            elif r == "zsky":
                model_parts.append(f"zsky-{settings.zsky_mode}")
            else:
                model_parts.append(settings.gpu_worker_model)
        locked_model = " + ".join(model_parts)
        use_headless_kaggle = "selfhost_gpu" in auto_racers

    if locked_provider == "flux_motion":
        return await generate_video_reel(
            db,
            image_provider=image_provider,
            storage=storage,
            llm=llm,
            story_id=story_id,
            payload=VideoReelGenerateRequest(
                aspect_ratio=payload.aspect_ratio,
                visual_style=payload.visual_style,
                target_shot_seconds=min(8.0, payload.target_shot_seconds),
                max_shots=payload.max_shots,
                poses_per_shot=2,
                episode_number=payload.episode_number,
            ),
            owner_id=owner_id,
            owner_email=owner_email,
        )

    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    episodes = await scripts_service.list_episodes(db, story.id)
    characters = await characters_service.list_characters(
        db,
        owner_id=owner_id,
        story_id=story.id,
    )

    exact_sync = bool(story.audio_timeline)
    full_timeline = (
        list(story.audio_timeline)
        if exact_sync and story.audio_timeline
        else build_fallback_timeline(story, episodes)
    )
    timeline, capped_duration, was_capped = filter_timeline_for_free_plan(
        full_timeline,
        max_duration_seconds=FREE_PLAN_MAX_VIDEO_SECONDS,
        episode_number=payload.episode_number,
    )
    # Match shot pacing cleanly to the active provider(s).
    # Race mode uses <= 5s shots so Agnes, ZSky (5s max), and Kaggle/Colab wan-1.3b (5s max) match 1:1!
    shot_duration_target = (
        max(4.0, min(5.0, payload.target_shot_seconds))
        if use_race_mode
        else max(4.0, min(12.0, payload.target_shot_seconds))
        if locked_provider == "agnes"
        else 5.0
        if locked_provider == "zsky"
        else max(3.0, min(5.0, payload.target_shot_seconds))
    )
    shots = group_timeline_into_shots(
        timeline,
        target_shot_seconds=shot_duration_target,
        max_shots=payload.max_shots,
        total_audio_duration=capped_duration,
    )
    if not shots:
        raise DomainValidationError("Story has no scenes or text to turn into video yet.")

    shots = await plan_shot_motion_prompts(
        story=story,
        shots=shots,
        characters=characters,
        visual_style=payload.visual_style,
        poses_per_shot=2,
        llm=llm,
        episodes=episodes,
    )
    for shot in shots:
        shot["status"] = "pending"
        shot["retry_count"] = 0
        shot["provider"] = locked_provider
        shot["error"] = None
        shot["clip_url"] = None
        shot["external_job_id"] = None

    width, height = _clip_dims(payload.aspect_ratio)
    gen_w, gen_h = get_generation_dims(payload.aspect_ratio)
    ref_urls, ref_prefix, ref_names_tuple = _build_agnes_reference_context(characters, limit=5)

    job = await jobs_service.create_running_job(
        db,
        job_type=JobType.VIDEO_GENERATION,
        provider=locked_provider,
        story_id=story.id,
        owner_id=owner_id,
        owner_email=owner_email,
        payload={
            "mode": "story_locked_async",
            "locked_provider": locked_provider,
            "locked_model": locked_model,
            "shot_count": len(shots),
            "use_keyframe_i2v": payload.use_keyframe_i2v,
            "headless_kaggle": use_headless_kaggle,
        },
    )

    failures: list[str] = []
    auto_started_kaggle = False
    next_submit_at: str | None = None
    agnes_next_submit_at: str | None = None
    zsky_next_submit_at: str | None = None
    kaggle_last_triggered_at: str | None = None
    agnes_queue_started_at: str | None = None
    agnes_fallback_reason: str | None = None

    if use_race_mode:
        # Prepare every shot with independent per-provider attempts; first finished wins each shot!
        for shot in shots:
            shot["attempts"] = {r: {"status": "pending", "external_job_id": None, "error": None} for r in auto_racers}
        now = datetime.now(UTC)
        temp_plan: dict[str, Any] = {
            "aspect_ratio": payload.aspect_ratio,
            "reference_image_urls": list(ref_urls),
            "reference_cast_prefix": ref_prefix,
            "racers": auto_racers,
        }
        agnes_prov = AgnesVideoProvider(settings)
        zsky_prov = ZSkyVideoProvider(settings)
        if "agnes" in auto_racers:
            ok, err_msg = await _submit_race_attempt_for_provider(
                shot=shots[0],
                racer="agnes",
                plan=temp_plan,
                agnes_prov=agnes_prov,
                zsky_prov=zsky_prov,
            )
            agnes_next_submit_at = (
                now + timedelta(seconds=settings.agnes_min_interval_seconds if ok else 60)
            ).isoformat()
            if err_msg:
                failures.append(err_msg)
        if "zsky" in auto_racers:
            ok, err_msg = await _submit_race_attempt_for_provider(
                shot=shots[0],
                racer="zsky",
                plan=temp_plan,
                agnes_prov=agnes_prov,
                zsky_prov=zsky_prov,
            )
            zsky_next_submit_at = (
                now + timedelta(seconds=settings.zsky_min_interval_seconds if ok else 20)
            ).isoformat()
            if err_msg:
                failures.append(err_msg)
        if "selfhost_gpu" in auto_racers:
            if not _is_headless_worker_recent() and is_kaggle_auto_start_configured(settings):
                ok, msg = await trigger_kaggle_kernel(settings)
                auto_started_kaggle = ok
                kaggle_last_triggered_at = now.isoformat()
                if not ok:
                    failures.append(f"Kaggle auto-start warning: {msg}")
    elif locked_provider == "agnes":
        agnes_prov = AgnesVideoProvider(settings)
        agnes_queue_started_at = datetime.now(UTC).isoformat()
        # Submit ONLY shot #1 right away to respect Agnes free-tier ~1 req/min pacing!
        first = shots[0]
        motion_hint = (first.get("pose_edits") or [""])[0]
        full_prompt = _format_agnes_shot_prompt(str(first["base_prompt"]), motion_hint, ref_prefix)
        try:
            sub = await agnes_prov.submit_clip(
                VideoClipRequest(
                    prompt=full_prompt,
                    width=1280 if payload.aspect_ratio == "16:9" else 720,
                    height=720 if payload.aspect_ratio == "16:9" else 1280,
                    duration_seconds=max(4.0, min(12.0, float(first.get("duration_sec") or 10.0))),
                    aspect_ratio=payload.aspect_ratio,
                    reference_image_urls=ref_urls,
                )
            )
            first["external_job_id"] = sub.external_job_id
            first["status"] = sub.status
            first["error"] = None
            next_submit_at = (
                datetime.now(UTC) + timedelta(seconds=settings.agnes_min_interval_seconds)
            ).isoformat()
        except Exception as exc:
            err_text = str(exc)[:300]
            can_zsky = _is_zsky_configured(settings)
            can_fallback_kaggle = is_kaggle_auto_start_configured(settings) or _is_headless_worker_recent()
            if can_zsky:
                # Step 1 -> Step 2: switch ENTIRE story to ZSky AI before clip #1 completes!
                zsky_prov = ZSkyVideoProvider(settings)
                locked_provider = "zsky"
                locked_model = zsky_prov.model_name
                use_headless_kaggle = False
                agnes_queue_started_at = None
                agnes_fallback_reason = err_text
                for s in shots:
                    s["status"] = "pending"
                    s["external_job_id"] = None
                    s["provider"] = "zsky"
                    s["error"] = None
                try:
                    zsky_prompt = f"{first['base_prompt']} {motion_hint}".strip()[:1950]
                    sub = await zsky_prov.submit_clip(
                        VideoClipRequest(
                            prompt=zsky_prompt,
                            duration_seconds=5.0,
                            aspect_ratio=payload.aspect_ratio,
                        ),
                    )
                    first["external_job_id"] = sub.external_job_id
                    first["status"] = sub.status
                    next_submit_at = (
                        datetime.now(UTC) + timedelta(seconds=settings.zsky_min_interval_seconds)
                    ).isoformat()
                    failures.append(f"Agnes failed ({err_text}) — switched entire story to ZSky AI ({locked_model}).")
                except Exception as z_exc:
                    if can_fallback_kaggle:
                        locked_provider = "selfhost_gpu"
                        locked_model = settings.gpu_worker_model
                        use_headless_kaggle = True
                        agnes_fallback_reason = f"{err_text} -> ZSky failed: {str(z_exc)[:180]}"
                        for s in shots:
                            s["status"] = "pending"
                            s["external_job_id"] = None
                            s["provider"] = "selfhost_gpu"
                            s["error"] = None
                        if not _is_headless_worker_recent() and is_kaggle_auto_start_configured(settings):
                            auto_started_kaggle, msg = await trigger_kaggle_kernel(settings)
                            kaggle_last_triggered_at = datetime.now(UTC).isoformat()
                            failures.append(f"Agnes & ZSky failed — switched entire story to Kaggle {locked_model} ({msg}).")
                        else:
                            failures.append(f"Agnes & ZSky failed — switched entire story to Kaggle {locked_model}.")
                    else:
                        first["status"] = "pending"
                        first["error"] = str(z_exc)[:300]
                        next_submit_at = (datetime.now(UTC) + timedelta(seconds=30)).isoformat()
                        failures.append(f"Switched to ZSky, shot 1 deferred: {z_exc}")
            elif can_fallback_kaggle:
                # Step 1 -> Step 3: switch ENTIRE story to Kaggle wan-1.3b!
                locked_provider = "selfhost_gpu"
                locked_model = settings.gpu_worker_model
                use_headless_kaggle = True
                agnes_queue_started_at = None
                agnes_fallback_reason = err_text
                for s in shots:
                    s["status"] = "pending"
                    s["external_job_id"] = None
                    s["provider"] = "selfhost_gpu"
                    s["error"] = None
                if not _is_headless_worker_recent() and is_kaggle_auto_start_configured(settings):
                    auto_started_kaggle, msg = await trigger_kaggle_kernel(settings)
                    kaggle_last_triggered_at = datetime.now(UTC).isoformat()
                    failures.append(f"Agnes failed ({err_text}) — switched entire story to Kaggle {locked_model} ({msg}).")
                else:
                    failures.append(f"Agnes failed ({err_text}) — switched entire story to Kaggle {locked_model}.")
            else:
                first["status"] = "pending"
                first["error"] = err_text
                next_submit_at = (datetime.now(UTC) + timedelta(seconds=60)).isoformat()
                failures.append(f"Shot 1 deferred (will retry on Agnes): {exc}")
    elif locked_provider == "zsky":
        zsky_prov = ZSkyVideoProvider(settings)
        first = shots[0]
        motion_hint = (first.get("pose_edits") or [""])[0]
        full_prompt = f"{first['base_prompt']} {motion_hint}".strip()[:4000]
        try:
            sub = await zsky_prov.submit_clip(
                VideoClipRequest(
                    prompt=full_prompt[:1950],
                    duration_seconds=5.0,
                    aspect_ratio=payload.aspect_ratio,
                ),
            )
            first["external_job_id"] = sub.external_job_id
            first["status"] = sub.status
            first["error"] = None
            next_submit_at = (
                datetime.now(UTC) + timedelta(seconds=settings.zsky_min_interval_seconds)
            ).isoformat()
        except Exception as z_exc:
            can_fallback_kaggle = is_kaggle_auto_start_configured(settings) or _is_headless_worker_recent()
            if can_fallback_kaggle:
                locked_provider = "selfhost_gpu"
                locked_model = settings.gpu_worker_model
                use_headless_kaggle = True
                agnes_fallback_reason = f"ZSky failed: {str(z_exc)[:240]}"
                for s in shots:
                    s["status"] = "pending"
                    s["external_job_id"] = None
                    s["provider"] = "selfhost_gpu"
                    s["error"] = None
                if not _is_headless_worker_recent() and is_kaggle_auto_start_configured(settings):
                    auto_started_kaggle, msg = await trigger_kaggle_kernel(settings)
                    kaggle_last_triggered_at = datetime.now(UTC).isoformat()
                    failures.append(f"ZSky failed ({z_exc}) — switched entire story to Kaggle {locked_model} ({msg}).")
                else:
                    failures.append(f"ZSky failed ({z_exc}) — switched entire story to Kaggle {locked_model}.")
            else:
                first["status"] = "pending"
                first["error"] = str(z_exc)[:300]
                next_submit_at = (datetime.now(UTC) + timedelta(seconds=30)).isoformat()
                failures.append(f"Shot 1 deferred (will retry on ZSky): {z_exc}")
    elif use_headless_kaggle:
        # Unified outbound polling pool: Kaggle MiniMax H3 renders BOTH 2D and 3D jobs.
        if not _is_headless_worker_recent() and is_kaggle_auto_start_configured(settings):
            ok, msg = await trigger_kaggle_kernel(settings)
            auto_started_kaggle = ok
            kaggle_last_triggered_at = datetime.now(UTC).isoformat()
            if not ok:
                failures.append(f"Kaggle auto-start warning: {msg}")
    else:
        # Local ngrok mode: submit directly to live notebook worker, degrading I2V->T2V on Cloudflare 429!
        gpu_prov = (
            video_provider
            if isinstance(video_provider, SelfHostGPUVideoProvider)
            else SelfHostGPUVideoProvider(settings)
        )
        sem = asyncio.Semaphore(2)
        portrait_cache: dict[str, bytes | None] = {}

        async def _submit_one(shot: dict[str, Any]) -> None:
            async with sem:
                keyframe_bytes: bytes | None = None
                if payload.use_keyframe_i2v:
                    matched_char = _match_character_for_shot(shot, characters)
                    ref_portrait = (
                        await _load_character_portrait_bytes(matched_char, portrait_cache)
                        if matched_char is not None
                        else None
                    )
                    keyframe_bytes, kf_url = await _try_generate_optional_keyframe(
                        image_provider,
                        storage,
                        story_id=story.id,
                        shot_number=int(shot["shot_number"]),
                        prompt=str(shot["base_prompt"]),
                        width=gen_w,
                        height=gen_h,
                        aspect_ratio=payload.aspect_ratio,
                        reference_portrait_bytes=ref_portrait,
                    )
                    if kf_url:
                        shot["keyframe_url"] = kf_url

                motion_hint = (shot.get("pose_edits") or [""])[0]
                full_prompt = _compose_clean_video_prompt(str(shot["base_prompt"]), payload.visual_style, motion_hint)
                try:
                    sub = await gpu_prov.submit_clip(
                        VideoClipRequest(
                            prompt=full_prompt,
                            width=width,
                            height=height,
                            duration_seconds=min(4.5, max(2.5, float(shot.get("duration_sec") or 4.0))),
                            fps=24,
                            aspect_ratio=payload.aspect_ratio,
                            image_bytes=keyframe_bytes,
                        )
                    )
                    shot["external_job_id"] = sub.external_job_id
                    shot["status"] = sub.status
                    shot["error"] = None
                except Exception as exc:
                    shot["status"] = "failed"
                    shot["error"] = str(exc)[:300]
                    failures.append(f"Shot {shot['shot_number']}: {exc}")

        await asyncio.gather(*[_submit_one(s) for s in shots])

    total_dur = round(float(capped_duration or shots[-1]["end_sec"]), 2)
    priority_now = datetime.now(UTC).isoformat()
    plan: dict[str, Any] = {
        "aspect_ratio": payload.aspect_ratio,
        "visual_style": payload.visual_style,
        "poses_per_shot": 1,
        "target_shot_seconds": shot_duration_target,
        "episode_number": payload.episode_number,
        "capped_to_free_limit": was_capped,
        "exact_sync": exact_sync,
        "total_duration_seconds": total_dur,
        "shots": shots,
        "timeline": timeline,
        "provider": locked_provider,
        "model": locked_model,
        "locked_provider": locked_provider,
        "locked_model": locked_model,
        "headless_kaggle": use_headless_kaggle,
        "race_mode": use_race_mode,
        "racers": auto_racers if use_race_mode else [locked_provider],
        "agnes_next_submit_at": agnes_next_submit_at,
        "zsky_next_submit_at": zsky_next_submit_at,
        "auto_started_kaggle": auto_started_kaggle,
        "kaggle_last_triggered_at": kaggle_last_triggered_at,
        "next_submit_at": next_submit_at,
        "agnes_queue_started_at": agnes_queue_started_at,
        "agnes_fallback_reason": agnes_fallback_reason,
        "use_keyframe_i2v": payload.use_keyframe_i2v,
        "reference_image_urls": list(ref_urls),
        "reference_character_names": list(ref_names_tuple),
        "reference_cast_prefix": ref_prefix,
        "worker_priority_at": priority_now,
    }
    await _supersede_other_gpu_queues(
        db,
        owner_id=owner_id,
        active_story_id=story.id,
        style_bucket=_reel_bucket(payload.visual_style),
        reason=f"Paused — {_reel_bucket(payload.visual_style).upper()} worker switched to newer story '{story.title}'.",
    )
    # Re-read the freshest JSONB snapshot (with row lock) right before saving so clips
    # completed by Kaggle/Colab while `submit_ai_video_shots` ran are NEVER overwritten!
    try:
        fresh_stmt = (
            select(Story)
            .where(Story.id == story.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        fresh_story = (await db.execute(fresh_stmt)).scalar_one_or_none()
        if fresh_story is not None:
            story = fresh_story
    except Exception:
        pass
    existing_plan = dict(story.video_reel_plan or {})
    existing_video_url = story.video_url
    prev_top_bucket = _reel_bucket(existing_plan) if existing_plan.get("shots") else None
    new_bucket = _reel_bucket(plan)
    story.video_reel_plan = _with_preserved_variants(
        existing_plan,
        plan,
        existing_video_url=existing_video_url,
    )
    if prev_top_bucket is None or prev_top_bucket == new_bucket:
        story.video_url = None
    await db.flush()

    queued_count = sum(1 for s in shots if s.get("status") in {"pending", "queued", "running"})
    await jobs_service.complete_job(
        db,
        job,
        result={
            "locked_provider": locked_provider,
            "locked_model": locked_model,
            "queued": queued_count,
            "failed": len(failures),
            "headless_kaggle": use_headless_kaggle,
        },
    )
    return _to_video_plan_response(story, dict(story.video_reel_plan or plan), failures)


async def _advance_agnes_plan(
    db: AsyncSession,
    *,
    story: Story,
    storage: MediaStorage,
    agnes_prov: AgnesVideoProvider,
) -> tuple[dict[str, Any], bool, list[str]]:
    """Advance an Agnes story-locked queue: poll active shots + submit next paced clip."""
    plan = dict(story.video_reel_plan or {})
    shots = [dict(s) for s in (plan.get("shots") or [])]
    failures: list[str] = []
    changed = False

    # 0. Fail-safe: if Agnes has completed 0 clips and waited > max wait (default 600s = 10 min),
    # switch the ENTIRE story cleanly to Step 2 (ZSky AI) if configured, else Step 3 (Kaggle wan-1.3b).
    await _refresh_worker_heartbeat(db)
    now = datetime.now(UTC)
    done_count = sum(1 for s in shots if s.get("clip_url") or s.get("gif_url"))
    can_zsky = _is_zsky_configured(settings)
    can_fallback_kaggle = is_kaggle_auto_start_configured(settings) or _is_headless_worker_recent()
    queue_started_raw = plan.get("agnes_queue_started_at")
    if done_count == 0 and (can_zsky or can_fallback_kaggle) and isinstance(queue_started_raw, str) and queue_started_raw:
        try:
            started_dt = datetime.fromisoformat(queue_started_raw)
            if started_dt.tzinfo is None:
                started_dt = started_dt.replace(tzinfo=UTC)
            waited_sec = (now - started_dt).total_seconds()
            if waited_sec >= settings.agnes_max_queue_wait_seconds:
                last_err = next((str(s.get("error")) for s in shots if s.get("error")), "")
                reason = f"Agnes queue wait exceeded {int(settings.agnes_max_queue_wait_seconds // 60)} min ({int(waited_sec)}s elapsed)"
                if last_err:
                    reason += f" — {last_err}"
                if can_zsky:
                    new_plan = await _switch_story_to_zsky(db, story=story, plan=plan, reason=reason)
                else:
                    new_plan = await _switch_story_to_kaggle(db, story=story, plan=plan, reason=reason)
                return new_plan, True, [reason]
        except ValueError:
            pass

    # 1. Poll every in-flight Agnes clip
    for shot in shots:
        ext_id = shot.get("external_job_id")
        if not ext_id or shot.get("status") not in {"queued", "running"}:
            continue
        try:
            st = await agnes_prov.get_status(str(ext_id))
            if st.status == "completed":
                mp4_bytes = await agnes_prov.download_clip(str(ext_id), output_url=st.output_url)
                clip_path = f"stories/{story.id}/clips/shot-{int(shot['shot_number']):02d}.mp4"
                url = _with_cache_bust(
                    await storage.upload_bytes(path=clip_path, data=mp4_bytes, content_type="video/mp4")
                )
                shot["clip_url"] = url
                shot["status"] = "completed"
                shot["output_url"] = st.output_url
                shot["error"] = None
                done_count += 1
                changed = True
            elif st.status == "failed":
                err_msg = st.error or "Agnes generation failed."
                if done_count == 0 and (can_zsky or can_fallback_kaggle):
                    if can_zsky:
                        new_plan = await _switch_story_to_zsky(
                            db,
                            story=story,
                            plan=plan,
                            reason=f"Agnes error on shot {shot['shot_number']}: {err_msg}",
                        )
                        return new_plan, True, [f"Switched entire story to ZSky AI: {err_msg}"]
                    new_plan = await _switch_story_to_kaggle(
                        db,
                        story=story,
                        plan=plan,
                        reason=f"Agnes error on shot {shot['shot_number']}: {err_msg}",
                    )
                    return new_plan, True, [f"Switched entire story to Kaggle {settings.gpu_worker_model}: {err_msg}"]
                retries = int(shot.get("retry_count") or 0)
                if retries < _MAX_CLIP_RETRIES:
                    shot["retry_count"] = retries + 1
                    shot["external_job_id"] = None
                    shot["status"] = "pending"
                    shot["error"] = f"Retrying ({retries + 1}/{_MAX_CLIP_RETRIES}): {err_msg}"
                else:
                    shot["status"] = "failed"
                    shot["error"] = err_msg
                    failures.append(f"Shot {shot['shot_number']}: {shot['error']}")
                changed = True
            elif st.status != shot.get("status"):
                shot["status"] = st.status
                changed = True
        except Exception as exc:
            # Never fail an Agnes clip on a transient poll timeout during a queue wait.
            failures.append(f"Shot {shot['shot_number']} poll notice: {exc}")

    # 2. Submit at most ONE next pending shot when pacing window has elapsed
    next_submit_raw = plan.get("next_submit_at")
    can_submit = True
    if isinstance(next_submit_raw, str) and next_submit_raw:
        try:
            due = datetime.fromisoformat(next_submit_raw)
            if due.tzinfo is None:
                due = due.replace(tzinfo=UTC)
            can_submit = now >= due
        except ValueError:
            can_submit = True

    if can_submit:
        next_shot = next((s for s in shots if (s.get("status") or "pending") == "pending"), None)
        if next_shot is not None:
            ref_urls = tuple(str(u) for u in (plan.get("reference_image_urls") or [])[:5])
            ref_prefix = str(plan.get("reference_cast_prefix") or "")
            aspect_ratio = str(plan.get("aspect_ratio") or "16:9")
            motion_hint = (next_shot.get("pose_edits") or [""])[0]
            full_prompt = _format_agnes_shot_prompt(
                str(next_shot.get("base_prompt", "")),
                motion_hint,
                ref_prefix,
            )
            try:
                sub = await agnes_prov.submit_clip(
                    VideoClipRequest(
                        prompt=full_prompt,
                        width=1280 if aspect_ratio == "16:9" else 720,
                        height=720 if aspect_ratio == "16:9" else 1280,
                        duration_seconds=max(4.0, min(12.0, float(next_shot.get("duration_sec") or 10.0))),
                        aspect_ratio=aspect_ratio,
                        reference_image_urls=ref_urls,
                    )
                )
                next_shot["external_job_id"] = sub.external_job_id
                next_shot["status"] = sub.status
                next_shot["error"] = None
                plan["next_submit_at"] = (
                    now + timedelta(seconds=settings.agnes_min_interval_seconds)
                ).isoformat()
                changed = True
            except Exception as exc:
                next_shot["error"] = str(exc)[:300]
                # Back off 60s on rate limit / transient error — keep SAME locked model!
                plan["next_submit_at"] = (now + timedelta(seconds=60)).isoformat()
                failures.append(f"Shot {next_shot['shot_number']} deferred on Agnes: {exc}")
                changed = True

    if changed:
        new_plan = {**plan, "shots": shots}
        story.video_reel_plan = new_plan
        await db.flush()
        plan = new_plan
        if all(s.get("clip_url") or s.get("gif_url") for s in shots) and not story.video_url:
            await _maybe_auto_render_mp4(db, storage=storage, story=story)
            plan = dict(story.video_reel_plan or plan)
    return plan, changed, failures


async def _advance_zsky_plan(
    db: AsyncSession,
    *,
    story: Story,
    storage: MediaStorage,
    zsky_prov: ZSkyVideoProvider,
) -> tuple[dict[str, Any], bool, list[str]]:
    """Advance a ZSky story-locked queue one clip at a time (polite to ZSky's shared free queue)."""
    plan = dict(story.video_reel_plan or {})
    shots = [dict(s) for s in (plan.get("shots") or [])]
    failures: list[str] = []
    changed = False
    now = datetime.now(UTC)
    await _refresh_worker_heartbeat(db)
    done_count = sum(1 for s in shots if s.get("clip_url") or s.get("gif_url"))
    can_fallback_kaggle = is_kaggle_auto_start_configured(settings) or _is_headless_worker_recent()

    active_exists = False
    for shot in shots:
        ext_id = shot.get("external_job_id")
        if not ext_id or shot.get("status") not in {"queued", "running"}:
            continue
        try:
            st = await zsky_prov.get_status(str(ext_id))
            if st.status == "completed":
                mp4_bytes = await zsky_prov.download_clip(str(ext_id), output_url=st.output_url)
                clip_path = f"stories/{story.id}/clips/shot-{int(shot['shot_number']):02d}.mp4"
                url = _with_cache_bust(
                    await storage.upload_bytes(path=clip_path, data=mp4_bytes, content_type="video/mp4")
                )
                shot["clip_url"] = url
                shot["status"] = "completed"
                shot["output_url"] = st.output_url
                shot["error"] = None
                done_count += 1
                changed = True
            elif st.status == "failed":
                err_msg = st.error or "ZSky generation failed."
                if done_count == 0 and can_fallback_kaggle:
                    new_plan = await _switch_story_to_kaggle(
                        db,
                        story=story,
                        plan=plan,
                        reason=f"ZSky error on shot {shot['shot_number']}: {err_msg}",
                    )
                    return new_plan, True, [f"Switched entire story to Kaggle {settings.gpu_worker_model}: {err_msg}"]
                retries = int(shot.get("retry_count") or 0)
                if retries < _MAX_CLIP_RETRIES:
                    shot["retry_count"] = retries + 1
                    shot["external_job_id"] = None
                    shot["status"] = "pending"
                    shot["error"] = f"Retrying ({retries + 1}/{_MAX_CLIP_RETRIES}): {err_msg}"
                else:
                    shot["status"] = "failed"
                    shot["error"] = err_msg
                    failures.append(f"Shot {shot['shot_number']}: {err_msg}")
                changed = True
            else:
                active_exists = True
                if st.status != shot.get("status"):
                    shot["status"] = st.status
                    changed = True
        except Exception as exc:
            active_exists = True
            failures.append(f"Shot {shot['shot_number']} poll notice: {exc}")

    # Free ZSky queue processes 1 job at a time — submit next clip when active job finishes.
    if not active_exists:
        next_submit_raw = plan.get("next_submit_at")
        can_submit = True
        if isinstance(next_submit_raw, str) and next_submit_raw:
            try:
                due = datetime.fromisoformat(next_submit_raw)
                if due.tzinfo is None:
                    due = due.replace(tzinfo=UTC)
                can_submit = now >= due
            except ValueError:
                can_submit = True
        if can_submit:
            next_shot = next((s for s in shots if (s.get("status") or "pending") == "pending"), None)
            if next_shot is not None:
                aspect_ratio = str(plan.get("aspect_ratio") or "16:9")
                motion_hint = (next_shot.get("pose_edits") or [""])[0]
                full_prompt = f"{next_shot.get('base_prompt', '')} {motion_hint}".strip()[:4000]
                try:
                    sub = await zsky_prov.submit_clip(
                        VideoClipRequest(
                            prompt=full_prompt[:1950],
                            duration_seconds=5.0,
                            aspect_ratio=aspect_ratio,
                        ),
                    )
                    next_shot["external_job_id"] = sub.external_job_id
                    next_shot["status"] = sub.status
                    next_shot["error"] = None
                    plan["next_submit_at"] = (
                        now + timedelta(seconds=settings.zsky_min_interval_seconds)
                    ).isoformat()
                    changed = True
                except Exception as exc:
                    err_msg = str(exc)[:300]
                    if done_count == 0 and can_fallback_kaggle:
                        new_plan = await _switch_story_to_kaggle(
                            db,
                            story=story,
                            plan=plan,
                            reason=f"ZSky submit error: {err_msg}",
                        )
                        return new_plan, True, [f"Switched entire story to Kaggle {settings.gpu_worker_model}: {err_msg}"]
                    next_shot["error"] = err_msg
                    plan["next_submit_at"] = (now + timedelta(seconds=30)).isoformat()
                    failures.append(f"Shot {next_shot['shot_number']} deferred on ZSky: {exc}")
                    changed = True

    if changed:
        new_plan = {**plan, "shots": shots}
        story.video_reel_plan = new_plan
        await db.flush()
        plan = new_plan
        if all(s.get("clip_url") or s.get("gif_url") for s in shots) and not story.video_url:
            await _maybe_auto_render_mp4(db, storage=storage, story=story)
            plan = dict(story.video_reel_plan or plan)
    return plan, changed, failures


async def poll_ai_video_shots(
    db: AsyncSession,
    *,
    video_provider: VideoProvider,
    storage: MediaStorage,
    story_id: uuid.UUID,
    owner_id: str,
) -> VideoReelPlanResponse:
    """Poll queued/running video shots using the story's LOCKED provider (never switches mid-story)."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    plan = dict(story.video_reel_plan or {})
    shots = [dict(s) for s in (plan.get("shots") or [])]
    if not shots:
        raise DomainValidationError("No video shots have been submitted yet.")

    locked = str(plan.get("locked_provider") or plan.get("provider") or video_provider.provider_name)

    if plan.get("race_mode") or locked == "race":
        plan, _changed, failures = await _advance_race_plan(
            db,
            story=story,
            storage=storage,
            agnes_prov=AgnesVideoProvider(settings),
            zsky_prov=ZSkyVideoProvider(settings),
        )
        return _to_video_plan_response(story, dict(story.video_reel_plan or plan), failures)

    if locked == "agnes":
        plan, _changed, failures = await _advance_agnes_plan(
            db,
            story=story,
            storage=storage,
            agnes_prov=AgnesVideoProvider(settings),
        )
        return _to_video_plan_response(story, dict(story.video_reel_plan or plan), failures)

    if locked == "zsky":
        plan, _changed, failures = await _advance_zsky_plan(
            db,
            story=story,
            storage=storage,
            zsky_prov=ZSkyVideoProvider(settings),
        )
        return _to_video_plan_response(story, dict(story.video_reel_plan or plan), failures)

    if locked == "selfhost_gpu" and plan.get("headless_kaggle"):
        # Headless Kaggle/Colab workers upload clips directly via /media/worker/* endpoints.
        if all(s.get("clip_url") or s.get("gif_url") for s in shots) and not plan.get("video_url") and not story.video_url:
            await _maybe_auto_render_mp4(db, storage=storage, story=story)
        return _to_video_plan_response(story, dict(story.video_reel_plan or plan), [])

    # Local ngrok selfhost_gpu polling + retry-in-place on the SAME locked model
    gpu_prov = (
        video_provider
        if isinstance(video_provider, SelfHostGPUVideoProvider)
        else SelfHostGPUVideoProvider(settings)
    )
    changed = False
    failures: list[str] = []
    for shot in shots:
        ext_id = shot.get("external_job_id")
        cur_status = shot.get("status") or "pending"
        if not ext_id or cur_status in {"completed", "failed"}:
            continue
        try:
            st = await gpu_prov.get_status(str(ext_id))
            if st.status == "completed":
                mp4_bytes = await gpu_prov.download_clip(str(ext_id))
                clip_path = f"stories/{story.id}/clips/shot-{int(shot['shot_number']):02d}.mp4"
                url = _with_cache_bust(
                    await storage.upload_bytes(
                        path=clip_path,
                        data=mp4_bytes,
                        content_type="video/mp4",
                    )
                )
                shot["clip_url"] = url
                shot["status"] = "completed"
                shot["error"] = None
                changed = True
            elif st.status == "failed":
                retries = int(shot.get("retry_count") or 0)
                if retries < _MAX_CLIP_RETRIES:
                    # Retry in-place on the SAME LTX-Video model!
                    width, height = _clip_dims(str(plan.get("aspect_ratio") or "16:9"))
                    kf_bytes = (
                        await _read_media_bytes(str(shot["keyframe_url"]))
                        if shot.get("keyframe_url")
                        else None
                    )
                    motion_hint = (shot.get("pose_edits") or [""])[0]
                    full_prompt = _compose_clean_video_prompt(
                        str(shot.get("base_prompt", "")),
                        str(plan.get("visual_style") or "comic_explainer"),
                        motion_hint,
                    )
                    sub = await gpu_prov.submit_clip(
                        VideoClipRequest(
                            prompt=full_prompt,
                            negative_prompt=get_negative_prompt_for_style(str(plan.get("visual_style") or "comic_explainer")),
                            width=width,
                            height=height,
                            duration_seconds=min(4.5, max(2.5, float(shot.get("duration_sec") or 4.0))),
                            fps=24,
                            image_bytes=kf_bytes,
                        )
                    )
                    shot["external_job_id"] = sub.external_job_id
                    shot["status"] = sub.status
                    shot["retry_count"] = retries + 1
                    shot["error"] = f"Auto-retrying ({retries + 1}/{_MAX_CLIP_RETRIES})"
                    changed = True
                else:
                    shot["status"] = "failed"
                    shot["error"] = st.error or "Video generation failed on GPU worker."
                    failures.append(f"Shot {shot['shot_number']}: {shot['error']}")
                    changed = True
            elif st.status != cur_status:
                shot["status"] = st.status
                changed = True
        except Exception as exc:
            failures.append(f"Shot {shot['shot_number']}: {exc}")

    if changed:
        plan = {**plan, "shots": shots}
        story.video_reel_plan = plan
        await db.flush()
        if all(s.get("clip_url") or s.get("gif_url") for s in shots) and not story.video_url:
            await _maybe_auto_render_mp4(db, storage=storage, story=story)
            plan = dict(story.video_reel_plan or plan)

    return _to_video_plan_response(story, dict(story.video_reel_plan or plan), failures)


async def resume_ai_video_shots(
    db: AsyncSession,
    *,
    video_provider: VideoProvider,
    story_id: uuid.UUID,
    owner_id: str,
    style_bucket: str | None = None,
) -> VideoReelPlanResponse:
    """Resume paused/failed shots on the EXACT SAME locked model inside its own lane (`2d` or `3d`)."""
    await _refresh_worker_heartbeat(db)
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    top_plan = dict(story.video_reel_plan or {})
    target_bucket = (
        style_bucket.strip().lower()
        if style_bucket and style_bucket.strip().lower() in {"2d", "3d"}
        else _reel_bucket(top_plan)
    )
    plan = _get_bucket_plan(top_plan, target_bucket) or dict(top_plan)
    shots = [dict(s) for s in (plan.get("shots") or [])]
    if not shots:
        raise DomainValidationError(f"No {target_bucket.upper()} video plan found to resume.")

    locked = str(plan.get("locked_provider") or plan.get("provider") or "selfhost_gpu")
    requeued = 0
    for shot in shots:
        if shot.get("clip_url") or shot.get("gif_url"):
            continue
        if shot.get("status") in {"failed", "pending"} or not shot.get("external_job_id"):
            shot["status"] = "pending"
            shot["external_job_id"] = None
            shot["retry_count"] = 0
            shot["error"] = None
            requeued += 1

    if plan.get("race_mode") or locked == "race":
        racers = list(plan.get("racers") or _get_available_racers(settings))
        now_iso = datetime.now(UTC).isoformat()
        for shot in shots:
            if shot.get("clip_url") or shot.get("gif_url"):
                continue
            shot["attempts"] = {r: {"status": "pending", "external_job_id": None, "error": None} for r in racers}
        plan["agnes_next_submit_at"] = now_iso
        plan["zsky_next_submit_at"] = now_iso
        if target_bucket == "3d" and "selfhost_gpu" in racers and not _is_worker_lane_recent("3d") and is_kaggle_auto_start_configured(settings):
            ok, _msg = await trigger_kaggle_kernel(settings)
            plan["auto_started_kaggle"] = ok
            plan["kaggle_last_triggered_at"] = now_iso
    elif locked in {"agnes", "zsky"}:
        plan["next_submit_at"] = datetime.now(UTC).isoformat()
    elif locked == "selfhost_gpu" and plan.get("headless_kaggle"):
        if target_bucket == "3d" and not _is_worker_lane_recent("3d") and is_kaggle_auto_start_configured(settings):
            ok, _msg = await trigger_kaggle_kernel(settings)
            plan["auto_started_kaggle"] = ok
            plan["kaggle_last_triggered_at"] = datetime.now(UTC).isoformat()
    elif locked == "selfhost_gpu" and requeued > 0:
        gpu_prov = (
            video_provider
            if isinstance(video_provider, SelfHostGPUVideoProvider)
            else SelfHostGPUVideoProvider(settings)
        )
        width, height = _clip_dims(str(plan.get("aspect_ratio") or "16:9"))
        for shot in shots:
            if shot.get("status") != "pending":
                continue
            kf_bytes = (
                await _read_media_bytes(str(shot["keyframe_url"]))
                if shot.get("keyframe_url")
                else None
            )
            motion_hint = (shot.get("pose_edits") or [""])[0]
            full_prompt = _compose_clean_video_prompt(
                str(shot.get("base_prompt", "")),
                str(plan.get("visual_style") or "comic_explainer"),
                motion_hint,
            )
            sub = await gpu_prov.submit_clip(
                VideoClipRequest(
                    prompt=full_prompt,
                    negative_prompt=get_negative_prompt_for_style(str(plan.get("visual_style") or "comic_explainer")),
                    width=width,
                    height=height,
                    duration_seconds=min(4.5, max(2.5, float(shot.get("duration_sec") or 4.0))),
                    fps=24,
                    image_bytes=kf_bytes,
                )
            )
            shot["external_job_id"] = sub.external_job_id
            shot["status"] = sub.status

    await _supersede_other_gpu_queues(
        db,
        owner_id=owner_id,
        active_story_id=story.id,
        style_bucket=target_bucket,
        reason=f"Paused — {target_bucket.upper()} worker resumed story '{story.title}'.",
    )
    new_plan = {
        **plan,
        "shots": shots,
        "pipeline_status": "running",
        "worker_priority_at": datetime.now(UTC).isoformat(),
    }
    story.video_reel_plan = _save_bucket_plan(top_plan, target_bucket, new_plan)
    await db.flush()
    return _to_video_plan_response(story, dict(story.video_reel_plan or new_plan))


async def regenerate_ai_video_shot(
    db: AsyncSession,
    *,
    video_provider: VideoProvider,
    story_id: uuid.UUID,
    shot_number: int,
    owner_id: str,
    style_bucket: str | None = None,
) -> VideoReelPlanResponse:
    """Re-submit one shot on the story's SAME locked model inside its own lane (`2d` or `3d`)."""
    await _refresh_worker_heartbeat(db)
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    top_plan = dict(story.video_reel_plan or {})
    target_bucket = (
        style_bucket.strip().lower()
        if style_bucket and style_bucket.strip().lower() in {"2d", "3d"}
        else _reel_bucket(top_plan)
    )
    plan = _get_bucket_plan(top_plan, target_bucket) or dict(top_plan)
    shots = [dict(s) for s in (plan.get("shots") or [])]
    target = next((s for s in shots if int(s.get("shot_number") or 0) == shot_number), None)
    if target is None:
        raise DomainValidationError(f"Shot {shot_number} not found in {target_bucket.upper()} lane.")

    locked = str(plan.get("locked_provider") or plan.get("provider") or "selfhost_gpu")
    shot_style = str(plan.get("visual_style") or "comic_explainer")
    target["retry_count"] = 0
    target["error"] = None
    target["clip_url"] = None
    target["gif_url"] = None
    target["external_job_id"] = None

    if plan.get("race_mode") or locked == "race":
        racers = list(plan.get("racers") or _get_available_racers(settings))
        now_iso = datetime.now(UTC).isoformat()
        target["status"] = "pending"
        target["winner_provider"] = None
        target["attempts"] = {r: {"status": "pending", "external_job_id": None, "error": None} for r in racers}
        plan["agnes_next_submit_at"] = now_iso
        plan["zsky_next_submit_at"] = now_iso
        plan["worker_priority_at"] = now_iso
        if target_bucket == "3d" and "selfhost_gpu" in racers and not _is_worker_lane_recent("3d") and is_kaggle_auto_start_configured(settings):
            await trigger_kaggle_kernel(settings)
            plan["kaggle_last_triggered_at"] = now_iso
    elif locked in {"agnes", "zsky"}:
        target["status"] = "pending"
        plan["next_submit_at"] = datetime.now(UTC).isoformat()
    elif locked == "selfhost_gpu" and plan.get("headless_kaggle"):
        now_iso = datetime.now(UTC).isoformat()
        target["status"] = "pending"
        plan["worker_priority_at"] = now_iso
        if target_bucket == "3d" and not _is_worker_lane_recent("3d") and is_kaggle_auto_start_configured(settings):
            await trigger_kaggle_kernel(settings)
            plan["kaggle_last_triggered_at"] = now_iso
    else:
        gpu_prov = (
            video_provider
            if isinstance(video_provider, SelfHostGPUVideoProvider)
            else SelfHostGPUVideoProvider(settings)
        )
        width, height = _clip_dims(str(plan.get("aspect_ratio") or "16:9"))
        keyframe_bytes = await _read_media_bytes(str(target["keyframe_url"])) if target.get("keyframe_url") else None
        motion_hint = (target.get("pose_edits") or [""])[0]
        full_prompt = _compose_clean_video_prompt(str(target.get("base_prompt", "")), shot_style, motion_hint)
        sub = await gpu_prov.submit_clip(
            VideoClipRequest(
                prompt=full_prompt,
                negative_prompt=get_negative_prompt_for_style(shot_style),
                width=width,
                height=height,
                duration_seconds=min(4.5, max(2.5, float(target.get("duration_sec") or 4.0))),
                fps=24,
                image_bytes=keyframe_bytes,
            )
        )
        target["external_job_id"] = sub.external_job_id
        target["status"] = sub.status

    new_plan = {**plan, "shots": shots, "video_url": None}
    story.video_reel_plan = _save_bucket_plan(top_plan, target_bucket, new_plan)
    if _reel_bucket(top_plan) == target_bucket:
        story.video_url = None
    await db.flush()
    return _to_video_plan_response(story, dict(story.video_reel_plan or new_plan))


# ---------------------------------------------------------------------------
# Headless Kaggle / Colab Outbound Worker Endpoints (NO ngrok required!)
# ---------------------------------------------------------------------------


async def _supersede_other_gpu_queues(
    db: AsyncSession,
    *,
    owner_id: str,
    active_story_id: uuid.UUID,
    reason: str,
    style_bucket: str | None = None,
) -> int:
    """Pause/cancel ALL unfinished GPU & stitch queues in the SAME worker lane (`2d` or `3d`).

    `claim_next_worker_shot` serves one shared Colab 2D worker and one shared Kaggle 3D worker
    across accounts, so superseding MUST match the same global scope (without filtering by owner_id).
    """
    _ = owner_id  # kept in signature for callers; worker lanes are global per bucket.
    stmt = select(Story).where(
        Story.id != active_story_id,
        Story.video_reel_plan.isnot(None),
    )
    others = list((await db.execute(stmt)).scalars().all())
    superseded_count = 0
    # Unified Kaggle MiniMax H3 queue: supersede older unfinished 2D & 3D GPU jobs globally.
    _ = style_bucket
    target_buckets = ["3d", "2d"]
    for old in others:
        top_old_plan = dict(old.video_reel_plan or {})
        story_dirty = False
        for bkt in target_buckets:
            old_plan = _get_bucket_plan(top_old_plan, bkt)
            if not old_plan:
                continue
            old_shots = [dict(s) for s in (old_plan.get("shots") or [])]
            dirty = False
            if old_plan.get("stitch_status") == "pending":
                old_plan["stitch_status"] = "cancelled"
                dirty = True
            for s in old_shots:
                if s.get("clip_url") or s.get("gif_url"):
                    continue
                attempts = dict(s.get("attempts") or {})
                if isinstance(attempts.get("selfhost_gpu"), dict):
                    gpu_att = dict(attempts["selfhost_gpu"])
                    if gpu_att.get("status") in {"pending", "queued", "running"}:
                        gpu_att["status"] = "cancelled"
                        gpu_att["error"] = reason
                        attempts["selfhost_gpu"] = gpu_att
                        s["attempts"] = attempts
                        dirty = True
                if (s.get("status") or "pending") in {"pending", "queued", "running"}:
                    s["status"] = "cancelled"
                    s["claimed_at"] = None
                    s["error"] = reason
                    dirty = True
            if dirty:
                old_plan["shots"] = old_shots
                old_plan["pipeline_status"] = "paused"
                old_plan["status_message"] = reason
                top_old_plan = _save_bucket_plan(top_old_plan, bkt, old_plan)
                story_dirty = True
        if story_dirty:
            old.video_reel_plan = top_old_plan
            superseded_count += 1
    if superseded_count:
        await db.flush()
    return superseded_count


def _get_bucket_plan(story_plan: dict[str, Any], bucket: str) -> dict[str, Any] | None:
    """Return the independent 2D or 3D reel plan for a story (checks `variants[bucket]` first)."""
    if bucket in {"2d", "3d"}:
        variants = story_plan.get("variants")
        if isinstance(variants, dict) and isinstance(variants.get(bucket), dict):
            return dict(variants[bucket])
        if _reel_bucket(story_plan) == bucket and story_plan.get("shots"):
            return _strip_variants(dict(story_plan))
        return None
    return dict(story_plan) if story_plan else None


def _save_bucket_plan(
    story_plan: dict[str, Any],
    bucket: str,
    updated_bucket_plan: dict[str, Any],
) -> dict[str, Any]:
    """Write updates into `variants[bucket]` without clobbering the other worker's lane."""
    variants: dict[str, Any] = {}
    raw_variants = story_plan.get("variants")
    if isinstance(raw_variants, dict):
        for k in ("2d", "3d"):
            if isinstance(raw_variants.get(k), dict):
                variants[k] = _strip_variants(dict(raw_variants[k]))
    if story_plan.get("shots"):
        top_bucket = _reel_bucket(story_plan)
        if top_bucket != bucket and top_bucket not in variants:
            variants[top_bucket] = _strip_variants(dict(story_plan))

    clean_update = _strip_variants(dict(updated_bucket_plan))
    variants[bucket] = clean_update

    if _reel_bucket(story_plan) == bucket or not story_plan.get("shots"):
        return {**clean_update, "variants": variants}
    return {**story_plan, "variants": variants}


async def claim_next_worker_shot(
    db: AsyncSession,
    *,
    storage: MediaStorage | None = None,
    stitch_only: bool = False,
    target_story_id: uuid.UUID | None = None,
    style_bucket: str = "all",
) -> WorkerClaimResponse:
    """Claim the next pending work item strictly honoring newest explicit submission priority."""
    stmt = select(Story).where(Story.video_reel_plan.isnot(None)).order_by(Story.updated_at.desc())
    stories = list((await db.execute(stmt)).scalars().all())
    normalized_bucket = (style_bucket or "all").strip().lower()
    # Unified Kaggle MiniMax H3 queue: always scan both 2D and 3D jobs regardless of
    # query param so existing notebooks sending `?style_bucket=3d` seamlessly serve 2D too.
    _ = normalized_bucket
    buckets_to_scan = ["3d", "2d"]

    def _lane_candidates() -> list[tuple[str, Story, str, dict[str, Any]]]:
        items: list[tuple[str, Story, str, dict[str, Any]]] = []
        for s in stories:
            top = dict(s.video_reel_plan or {})
            fallback_ts = s.updated_at.isoformat() if s.updated_at else ""
            for b in buckets_to_scan:
                p = _get_bucket_plan(top, b)
                if not p:
                    continue
                prio = str(p.get("worker_priority_at") or top.get("worker_priority_at") or fallback_ts)
                items.append((prio, s, b, p))
        items.sort(key=lambda item: item[0], reverse=True)
        return items

    candidates = _lane_candidates()
    pending_total = 0

    # 1. Prioritize fast ffmpeg stitch jobs (~20s) per lane so finished stories deliver immediately!
    for _prio, story, stitch_bucket, plan in candidates:
        if target_story_id is not None and story.id != target_story_id:
            continue
        if plan.get("stitch_status") != "pending":
            continue
        shots = list(plan.get("shots") or [])
        ready_shots = [s for s in shots if s.get("clip_url") or s.get("gif_url")]
        if not ready_shots:
            continue
        aspect_ratio: VideoAspectRatio = plan.get("stitch_aspect_ratio") or plan.get("aspect_ratio") or "16:9"
        width, height = get_render_dims(aspect_ratio)
        include_subs = bool(plan.get("stitch_include_subtitles", True))
        timeline = list(plan.get("timeline") or story.audio_timeline or [])
        ass_text = build_ass_subtitles(timeline, width=width, height=height) if include_subs and timeline else None

        audio_url: str | None = None
        audio_start_sec = 0.0
        ep_num = plan.get("episode_number")
        if ep_num is not None:
            episodes = await scripts_service.list_episodes(db, story.id)
            target_ep = next((e for e in episodes if e.episode_number == int(ep_num)), None)
            if target_ep and target_ep.audio_url:
                audio_url = target_ep.audio_url
            elif story.audio_url:
                audio_url = story.audio_url
                match_beat = next(
                    (b for b in (story.audio_timeline or []) if int(b.get("episode_number") or 1) == int(ep_num)),
                    None,
                )
                if match_beat:
                    audio_start_sec = float(match_beat.get("start_sec") or 0.0)
        elif story.audio_url:
            audio_url = story.audio_url

        top_plan = dict(story.video_reel_plan or {})
        story.video_reel_plan = _save_bucket_plan(
            top_plan,
            stitch_bucket,
            {**plan, "stitch_status": "running", "pipeline_status": "stitching"},
        )
        await db.flush()
        signed_upload_url: str | None = None
        public_upload_url: str | None = None
        if isinstance(storage, SupabaseMediaStorage):
            try:
                ep_num_sign = plan.get("episode_number")
                sign_path = (
                    f"stories/{story.id}/episodes/{int(ep_num_sign)}/video/final-{stitch_bucket}.mp4"
                    if ep_num_sign is not None and int(story.episode_count or 1) > 1
                    else f"stories/{story.id}/video/final-{stitch_bucket}.mp4"
                )
                signed_upload_url, public_upload_url = await storage.create_signed_upload_url(
                    path=sign_path,
                )
                public_upload_url = _with_cache_bust(public_upload_url)
            except Exception as sign_exc:
                logger.warning("Could not mint Supabase signed upload URL for %s: %s", story.id, sign_exc)
        stitch_job = WorkerStitchJob(
            story_id=story.id,
            aspect_ratio=aspect_ratio,
            width=width,
            height=height,
            include_subtitles=include_subs,
            clips=[
                WorkerStitchClip(
                    url=str(s["clip_url"]) if s.get("clip_url") else str(s["gif_url"]),
                    duration_sec=float(s.get("duration_sec") or 4.5),
                    ext="mp4" if s.get("clip_url") else "gif",
                    speaker=str(s.get("speaker") or ""),
                    caption=str(s.get("caption") or ""),
                )
                for s in ready_shots
            ],
            audio_url=audio_url,
            audio_start_sec=audio_start_sec,
            ass_subtitles=ass_text,
            upload_url=signed_upload_url,
            public_url=public_upload_url,
            force_external_audio=str(story.language or "").strip().lower().startswith("gu"),
        )
        return WorkerClaimResponse(stitch_job=stitch_job, pending_count=0)

    if stitch_only:
        return WorkerClaimResponse(stitch_job=None, pending_count=0)

    # 2. Enforce STRICT single-active-pool globally across the unified MiniMax H3 worker:
    # Keep ONLY the newest active story (whether 2D or 3D) and auto-cancel every older
    # unfinished GPU queue so restarted notebooks NEVER pull ghost old jobs!
    def _is_gpu_lane(p: dict[str, Any]) -> bool:
        lk = str(p.get("locked_provider") or p.get("provider") or "")
        return (bool(p.get("race_mode")) and "selfhost_gpu" in (p.get("racers") or [])) or (
            lk == "selfhost_gpu" and bool(p.get("headless_kaggle"))
        )

    def _has_unfinished_gpu_shot(p: dict[str, Any]) -> bool:
        for sh in (p.get("shots") or []):
            if not isinstance(sh, dict):
                continue
            if sh.get("clip_url") or sh.get("gif_url"):
                continue
            if (sh.get("status") or "pending") in {"pending", "queued", "running"}:
                return True
            atts = sh.get("attempts")
            gpu_att = atts.get("selfhost_gpu") if isinstance(atts, dict) else None
            if isinstance(gpu_att, dict) and gpu_att.get("status") in {"pending", "queued", "running"}:
                return True
        return False

    active_winner: tuple[uuid.UUID, str] | None = None
    for _prio, st, bkt, pl in candidates:
        if str(pl.get("pipeline_status") or "").lower() in {"paused", "cancelled"}:
            continue
        if not _is_gpu_lane(pl):
            continue
        if _has_unfinished_gpu_shot(pl):
            active_winner = (st.id, bkt)
            break

    pruned_any = False
    for _prio, st, bkt, pl in candidates:
        if active_winner is None or (st.id == active_winner[0] and bkt == active_winner[1]):
            continue
        if not _has_unfinished_gpu_shot(pl) and pl.get("stitch_status") != "pending":
            continue
        if not _is_gpu_lane(pl):
            continue
        p_shots = [dict(s) for s in (pl.get("shots") or [])]
        dirty = False
        if pl.get("stitch_status") == "pending":
            pl["stitch_status"] = "cancelled"
            dirty = True
        for sh in p_shots:
            if sh.get("clip_url") or sh.get("gif_url"):
                continue
            if (sh.get("status") or "pending") in {"pending", "queued", "running"}:
                sh["status"] = "cancelled"
                sh["claimed_at"] = None
                sh["error"] = "Auto-cancelled — Kaggle MiniMax worker switched to newest active story."
                dirty = True
            attempts = dict(sh.get("attempts") or {})
            if isinstance(attempts.get("selfhost_gpu"), dict):
                ga = dict(attempts["selfhost_gpu"])
                if ga.get("status") in {"pending", "queued", "running"}:
                    ga["status"] = "cancelled"
                    ga["claimed_at"] = None
                    ga["error"] = "Auto-cancelled — Kaggle MiniMax worker switched to newest active story."
                    attempts["selfhost_gpu"] = ga
                    sh["attempts"] = attempts
                    dirty = True
        if dirty:
            pl["shots"] = p_shots
            pl["pipeline_status"] = "cancelled"
            pl["status_message"] = "Auto-cancelled — Kaggle MiniMax worker switched to newest active story."
            st.video_reel_plan = _save_bucket_plan(dict(st.video_reel_plan or {}), bkt, pl)
            pruned_any = True
    if pruned_any:
        await db.flush()
        # Do NOT call `_lane_candidates()` after `db.flush()` because SQLAlchemy expires
        # `onupdate=func.now()` (`updated_at`), which raises MissingGreenlet in async sessions!
        candidates = [
            (prio, st, bkt, pl)
            for prio, st, bkt, pl in candidates
            if str(pl.get("pipeline_status") or "").lower() not in {"paused", "cancelled"}
        ]

    # 3. Claim the next pending shot strictly from the single winning active story!
    claimed_job: WorkerClaimedJob | None = None
    for _prio, story, bkt, plan in candidates:
        if True:
            if active_winner is None or story.id != active_winner[0] or bkt != active_winner[1]:
                continue
            if str(plan.get("pipeline_status") or "").lower() in {"paused", "cancelled"}:
                continue
            top_plan = dict(story.video_reel_plan or {})
            locked = str(plan.get("locked_provider") or plan.get("provider") or "")
            is_race_with_gpu = bool(plan.get("race_mode")) and "selfhost_gpu" in (plan.get("racers") or [])
            is_locked_gpu = locked == "selfhost_gpu" and bool(plan.get("headless_kaggle"))
            if not (is_race_with_gpu or is_locked_gpu):
                continue
            shots = [dict(s) for s in (plan.get("shots") or [])]
            for shot in shots:
                if shot.get("clip_url") or shot.get("gif_url"):
                    continue
                # Unified MiniMax H3 clips (both 2D and 3D) on Kaggle T4x2 take 6-15 min each!
                # Never reclaim a healthy running clip after 10 min (or it restarts from Shot 1).
                stale_limit_s = 1800

                def _is_stale_running(claimed_raw: Any, max_age_s: int = stale_limit_s) -> bool:
                    if not isinstance(claimed_raw, str) or not claimed_raw:
                        return True
                    try:
                        cdt = datetime.fromisoformat(claimed_raw)
                        if cdt.tzinfo is None:
                            cdt = cdt.replace(tzinfo=UTC)
                        return (datetime.now(UTC) - cdt).total_seconds() >= max_age_s
                    except ValueError:
                        return True

                if is_race_with_gpu:
                    attempts = dict(shot.get("attempts") or {})
                    gpu_att = dict(attempts.get("selfhost_gpu") or {"status": "pending"})
                    att_status = gpu_att.get("status")
                    if att_status == "running" and _is_stale_running(gpu_att.get("claimed_at")):
                        att_status = "pending"
                    if att_status != "pending":
                        continue
                else:
                    sh_status = shot.get("status") or "pending"
                    if sh_status == "running" and _is_stale_running(shot.get("claimed_at")):
                        sh_status = "pending"
                    if sh_status != "pending":
                        continue

                pending_total += 1
                if claimed_job is None:
                    width, height = _clip_dims(str(plan.get("aspect_ratio") or "16:9"))
                    shot_style = str(plan.get("visual_style") or "comic_explainer")
                    motion_hint = (shot.get("pose_edits") or [""])[0]
                    cur_num = int(shot.get("shot_number") or 0)
                    cur_idx = next((i for i, s in enumerate(shots) if int(s.get("shot_number") or 0) == cur_num), -1)
                    cur_scene = str(shot.get("scene_number") or shot.get("scene_id") or "").strip()
                    cur_base = str(shot.get("base_prompt") or "").strip()
                    anchor_shot: dict[str, Any] | None = None
                    if cur_idx > 0:
                        if cur_scene:
                            anchor_shot = next(
                                (
                                    s
                                    for s in shots[:cur_idx]
                                    if str(s.get("scene_number") or s.get("scene_id") or "").strip() == cur_scene
                                ),
                                None,
                            )
                        else:
                            low_base = cur_base.lower()
                            is_new_scene = any(
                                low_base.startswith(p)
                                for p in ("int.", "ext.", "cut to", "meanwhile", "later that", "next day", "next morning")
                            )
                            if not is_new_scene:
                                anchor_shot = shots[cur_idx - 1]
                    continuity_note = ""
                    inherited_keyframe: str | None = None
                    if anchor_shot is not None:
                        anchor_num = int(anchor_shot.get("shot_number") or 0)
                        anchor_loc = str(
                            anchor_shot.get("setting")
                            or anchor_shot.get("location")
                            or anchor_shot.get("base_prompt")
                            or ""
                        ).strip()[:240]
                        if anchor_loc:
                            continuity_note = (
                                f" CONTINUITY (same scene as Shot {anchor_num} — keep the exact same background, "
                                f"location, lighting, time of day, props, and character outfits): {anchor_loc}"
                            )
                        if not shot.get("keyframe_url") and anchor_shot.get("keyframe_url"):
                            inherited_keyframe = str(anchor_shot["keyframe_url"])
                    full_prompt = _compose_clean_video_prompt(
                        f"{cur_base}{continuity_note}",
                        shot_style,
                        motion_hint,
                        max_len=1100,
                    )
                    now_iso = datetime.now(UTC).isoformat()
                    if is_race_with_gpu:
                        attempts = dict(shot.get("attempts") or {})
                        gpu_att = dict(attempts.get("selfhost_gpu") or {})
                        gpu_att.update({"status": "running", "claimed_at": now_iso, "error": None})
                        attempts["selfhost_gpu"] = gpu_att
                        shot["attempts"] = attempts
                        if shot.get("status") == "pending":
                            shot["status"] = "running"
                    else:
                        shot["status"] = "running"
                        shot["error"] = None
                        shot["claimed_at"] = now_iso
                    top_plan = _save_bucket_plan(top_plan, bkt, {**plan, "shots": shots})
                    story.video_reel_plan = top_plan
                    await db.flush()
                    job_model = settings.gpu_worker_model if is_race_with_gpu else str(plan.get("locked_model") or settings.gpu_worker_model)
                    shot_style = str(plan.get("visual_style") or "comic_explainer")
                    raw_speaker = str(shot.get("speaker") or "").strip().upper()
                    dialogue_text = (
                        str(shot.get("caption") or "").strip()
                        if raw_speaker and raw_speaker not in {"NARRATOR", "VOICEOVER", "VO", "V.O."}
                        else ""
                    )
                    ref_urls = [
                        str(u)
                        for u in (plan.get("reference_image_urls") or [])
                        if isinstance(u, str) and u.startswith(("http://", "https://"))
                    ][:3]
                    story_lang = str(story.language or "English")
                    lang_low = story_lang.lower()
                    is_hindi = lang_low.startswith("hi")
                    is_gujarati = lang_low.startswith("gu")
                    # Resolve ONE canonical clean voice slice per speaker so every character keeps
                    # the exact SAME voice across all clips (never drifts from shot-to-shot slicing).
                    voice_sample_url: str | None = None
                    voice_start = float(shot.get("start_sec") or 0.0)
                    voice_dur = max(0.0, float(shot.get("end_sec") or voice_start + 5.0) - voice_start)
                    speaker_norm = str(shot.get("speaker") or "").strip().lower()
                    if not is_gujarati and dialogue_text:
                        ep_num = plan.get("episode_number")
                        timeline_beats = list(story.audio_timeline or [])
                        ep_beat_offset = 0.0
                        if ep_num is not None:
                            episodes = await scripts_service.list_episodes(db, story.id)
                            target_ep = next((e for e in episodes if e.episode_number == int(ep_num)), None)
                            if target_ep and target_ep.audio_url:
                                voice_sample_url = target_ep.audio_url
                                timeline_beats = [
                                    b for b in timeline_beats if int(b.get("episode_number") or 1) == int(ep_num)
                                ]
                                first_ep_beat = timeline_beats[0] if timeline_beats else None
                                if first_ep_beat:
                                    ep_beat_offset = float(first_ep_beat.get("start_sec") or 0.0)
                            elif story.audio_url:
                                voice_sample_url = story.audio_url
                                match_beat = next(
                                    (b for b in timeline_beats if int(b.get("episode_number") or 1) == int(ep_num)),
                                    None,
                                )
                                if match_beat:
                                    voice_start += float(match_beat.get("start_sec") or 0.0)
                        elif story.audio_url:
                            voice_sample_url = story.audio_url

                        # Pick the FIRST clean solo beat (>= 1.5s) spoken by this exact character
                        # as their permanent voice reference slice for every shot in the story.
                        if voice_sample_url and speaker_norm and timeline_beats:
                            speaker_beats = [
                                b
                                for b in timeline_beats
                                if str(b.get("speaker") or "").strip().lower() == speaker_norm
                            ]
                            if speaker_beats:
                                chosen = next(
                                    (b for b in speaker_beats if float(b.get("duration_sec") or 0.0) >= 1.5),
                                    speaker_beats[0],
                                )
                                b_start = float(chosen.get("start_sec") or 0.0) - ep_beat_offset
                                b_dur = float(chosen.get("duration_sec") or 3.5)
                                voice_start = max(0.0, b_start)
                                voice_dur = max(1.0, min(6.0, b_dur))
                    if is_hindi:
                        sound_hint = (
                            "Clear loud Bollywood Hindi voice acting with expressive Indian intonation, natural room tone, minimal background noise"
                            if dialogue_text
                            else "Light warm Indian ambient soundscape"
                        )
                    elif is_gujarati:
                        sound_hint = "Light warm Indian ambient soundscape, no speech"
                    else:
                        sound_hint = (
                            "Clear loud Indian-accent English voice acting (authentic Indian English accent, warm expressive Bollywood cadence), clean crisp dialogue"
                            if dialogue_text
                            else "Light warm Indian ambient soundscape"
                        )
                    music_hint = "Very soft warm Indian acoustic flute underline, low volume so dialogue stays loud and clear"
                    ref_char_names = ", ".join(
                        str(n).strip() for n in (plan.get("reference_character_names") or [])[:3] if str(n).strip()
                    )
                    speaker_clean = str(shot.get("speaker") or "").strip()
                    claimed_job = WorkerClaimedJob(
                        story_id=story.id,
                        shot_number=int(shot["shot_number"]),
                        prompt=full_prompt,
                        negative_prompt=get_negative_prompt_for_style(shot_style),
                        width=width,
                        height=height,
                        duration_seconds=min(5.0, max(3.0, float(shot.get("duration_sec") or 4.5))),
                        fps=16 if "wan" in job_model.lower() else 24,
                        keyframe_url=shot.get("keyframe_url") or inherited_keyframe,
                        model=job_model,
                        aspect_ratio=str(plan.get("aspect_ratio") or "9:16"),
                        visual_style=shot_style,
                        dialogue="" if is_gujarati else dialogue_text,
                        language=story_lang,
                        reference_image_urls=ref_urls,
                        ref_names=ref_char_names,
                        speaker=speaker_clean,
                        sound_hint=sound_hint,
                        music_hint=music_hint,
                        voice_sample_url=voice_sample_url,
                        voice_start_sec=round(voice_start, 3),
                        voice_duration_sec=round(voice_dur, 3),
                        story_title=str(story.title or ""),
                    )
    return WorkerClaimResponse(job=claimed_job, pending_count=max(0, pending_total - (1 if claimed_job else 0)))


async def get_story_video_download(
    db: AsyncSession,
    *,
    story_id: uuid.UUID,
    owner_id: str,
    shot_number: int | None = None,
) -> tuple[bytes, str, str]:
    """Read final/partial MP4 (or a single ready shot clip) bytes for attachment download."""
    import re

    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    slug = re.sub(r"[^a-z0-9]+", "-", (story.title or "storyflow").lower()).strip("-") or "storyflow"

    if shot_number is not None:
        shots = list((story.video_reel_plan or {}).get("shots") or [])
        target = next((s for s in shots if int(s.get("shot_number") or 0) == shot_number), None)
        if not target:
            raise DomainValidationError(f"Shot {shot_number} not found.")
        clip_url = target.get("clip_url")
        gif_url = target.get("gif_url")
        if clip_url:
            data = await _read_media_bytes(str(clip_url))
            return data, "video/mp4", f"{slug}-shot-{shot_number:02d}.mp4"
        if gif_url:
            data = await _read_media_bytes(str(gif_url))
            return data, "image/gif", f"{slug}-shot-{shot_number:02d}.gif"
        raise DomainValidationError(f"Shot {shot_number} does not have a finished clip yet.")

    if not story.video_url:
        raise DomainValidationError(
            "No rendered MP4 yet. Click 'Render .MP4' (works even with partial clips) or download any finished shot."
        )
    data = await _read_media_bytes(story.video_url)
    return data, "video/mp4", f"{slug}.mp4"


async def complete_worker_stitch(
    db: AsyncSession,
    *,
    storage: MediaStorage,
    story_id: uuid.UUID,
    mp4_bytes: bytes,
) -> dict[str, Any]:
    """Save the remotely stitched final/partial H.264/AAC MP4 uploaded by Kaggle."""
    if not mp4_bytes:
        raise DomainValidationError("Uploaded stitched MP4 file is empty.")
    stmt = select(Story).where(Story.id == story_id).with_for_update()
    story = (await db.execute(stmt)).scalar_one_or_none()
    if story is None:
        raise DomainValidationError(f"Story '{story_id}' not found.")

    top_plan = dict(story.video_reel_plan or {})
    # Detect which lane is currently stitching (so 2D and 3D stitches never overwrite each other).
    stitch_bucket = _reel_bucket(top_plan)
    raw_vars = top_plan.get("variants")
    if isinstance(raw_vars, dict):
        for candidate_bkt in ("2d", "3d"):
            v = raw_vars.get(candidate_bkt)
            if isinstance(v, dict) and v.get("stitch_status") == "running":
                stitch_bucket = candidate_bkt
                break
    plan = _get_bucket_plan(top_plan, stitch_bucket) or dict(top_plan)
    ep_num_stitch = plan.get("episode_number")
    stitch_path = (
        f"stories/{story.id}/episodes/{int(ep_num_stitch)}/video/final-{stitch_bucket}.mp4"
        if ep_num_stitch is not None and int(story.episode_count or 1) > 1
        else f"stories/{story.id}/video/final-{stitch_bucket}.mp4"
    )
    public_url = _with_cache_bust(
        await storage.upload_bytes(
            path=stitch_path,
            data=mp4_bytes,
            content_type="video/mp4",
        )
    )
    shots = list(plan.get("shots") or [])
    ready_count = sum(1 for s in shots if s.get("clip_url") or s.get("gif_url"))
    all_done = bool(shots) and ready_count >= len(shots)
    if _reel_bucket(top_plan) == stitch_bucket:
        story.video_url = public_url
    updated_plan = {
        **plan,
        "video_url": public_url,
        "stitch_status": "completed",
        "pipeline_status": "completed" if all_done else "running",
        "status_message": (
            f"Final {stitch_bucket.upper()} H.264 .MP4 stitched and ready to download!"
            if all_done
            else f"Partial {stitch_bucket.upper()} .MP4 ready ({ready_count}/{len(shots)} clips)! Remaining clips are still generating."
        ),
    }
    story.video_reel_plan = _save_bucket_plan(top_plan, stitch_bucket, updated_plan)
    await db.flush()
    await _on_video_stitch_completed(db, story, public_url)
    return {"status": "completed", "story_id": str(story.id), "style_bucket": stitch_bucket, "video_url": public_url}


async def complete_worker_stitch_from_url(
    db: AsyncSession,
    *,
    story_id: uuid.UUID,
    video_url: str,
) -> dict[str, Any]:
    """Finalize a stitch job after the worker uploaded the MP4 directly to Supabase Storage."""
    cleaned_url = video_url.strip()
    if not cleaned_url.startswith(("http://", "https://")):
        raise DomainValidationError("video_url must be an absolute HTTP(S) URL.")
    stmt = select(Story).where(Story.id == story_id).with_for_update()
    story = (await db.execute(stmt)).scalar_one_or_none()
    if story is None:
        raise DomainValidationError(f"Story '{story_id}' not found.")

    top_plan = dict(story.video_reel_plan or {})
    stitch_bucket = _reel_bucket(top_plan)
    if "final-2d.mp4" in cleaned_url:
        stitch_bucket = "2d"
    elif "final-3d.mp4" in cleaned_url:
        stitch_bucket = "3d"
    else:
        raw_vars = top_plan.get("variants")
        if isinstance(raw_vars, dict):
            for candidate_bkt in ("2d", "3d"):
                v = raw_vars.get(candidate_bkt)
                if isinstance(v, dict) and v.get("stitch_status") == "running":
                    stitch_bucket = candidate_bkt
                    break
    plan = _get_bucket_plan(top_plan, stitch_bucket) or dict(top_plan)
    shots = list(plan.get("shots") or [])
    ready_count = sum(1 for s in shots if s.get("clip_url") or s.get("gif_url"))
    all_done = bool(shots) and ready_count >= len(shots)
    if _reel_bucket(top_plan) == stitch_bucket:
        story.video_url = cleaned_url
    updated_plan = {
        **plan,
        "video_url": cleaned_url,
        "stitch_status": "completed",
        "pipeline_status": "completed" if all_done else "running",
        "status_message": (
            f"Final {stitch_bucket.upper()} H.264 .MP4 stitched on GitHub Actions and ready to download!"
            if all_done
            else f"Partial {stitch_bucket.upper()} .MP4 ready ({ready_count}/{len(shots)} clips)! Remaining clips are still generating."
        ),
    }
    story.video_reel_plan = _save_bucket_plan(top_plan, stitch_bucket, updated_plan)
    await db.flush()
    await _on_video_stitch_completed(db, story, cleaned_url)
    return {"status": "completed", "story_id": str(story.id), "video_url": cleaned_url}


async def fail_worker_stitch(
    db: AsyncSession,
    *,
    story_id: uuid.UUID,
    error_message: str,
) -> dict[str, Any]:
    """Retry a failed remote stitch job up to 2 times on Kaggle."""
    stmt = select(Story).where(Story.id == story_id)
    story = (await db.execute(stmt)).scalar_one_or_none()
    if story is None:
        raise DomainValidationError(f"Story '{story_id}' not found.")

    plan = dict(story.video_reel_plan or {})
    retries = int(plan.get("stitch_retries") or 0)
    if retries < _MAX_CLIP_RETRIES:
        next_status = "pending"
        msg = f"Retrying final MP4 stitch ({retries + 1}/{_MAX_CLIP_RETRIES}): {error_message[:220]}"
    else:
        next_status = "failed"
        msg = f"MP4 stitch failed: {error_message[:300]}"
    story.video_reel_plan = {
        **plan,
        "stitch_status": next_status,
        "stitch_retries": retries + 1,
        "status_message": msg,
    }
    await db.flush()
    return {"status": next_status, "error": msg}


async def complete_worker_shot(
    db: AsyncSession,
    *,
    storage: MediaStorage,
    story_id: uuid.UUID,
    shot_number: int,
    mp4_bytes: bytes,
    style_bucket: str = "all",
) -> dict[str, Any]:
    """Accept an uploaded MP4 clip into the worker's OWN lane (`2d` or `3d`) and auto-stitch when complete."""
    if not mp4_bytes:
        raise DomainValidationError("Uploaded MP4 file is empty.")
    stmt = select(Story).where(Story.id == story_id).with_for_update()
    story = (await db.execute(stmt)).scalar_one_or_none()
    if story is None:
        raise DomainValidationError(f"Story '{story_id}' not found.")

    top_plan = dict(story.video_reel_plan or {})
    normalized_bucket = (style_bucket or "all").strip().lower()
    # Unified queue resolver: prefer a lane where this exact shot is currently running (not yet done),
    # falling back to requested bucket or the top-level reel bucket.
    target_bucket = _reel_bucket(top_plan)
    scan_order = (
        [normalized_bucket] + [b for b in ("3d", "2d") if b != normalized_bucket]
        if normalized_bucket in {"2d", "3d"}
        else ["3d", "2d"]
    )
    matched_running = False
    for cand_bkt in scan_order:
        cand_plan = _get_bucket_plan(top_plan, cand_bkt)
        if not cand_plan:
            continue
        cand_shot = next(
            (s for s in (cand_plan.get("shots") or []) if int(s.get("shot_number") or 0) == shot_number),
            None,
        )
        if cand_shot and not cand_shot.get("clip_url") and cand_shot.get("status") == "running":
            target_bucket = cand_bkt
            matched_running = True
            break
    if not matched_running:
        for cand_bkt in scan_order:
            cand_plan = _get_bucket_plan(top_plan, cand_bkt)
            if cand_plan and any(
                int(s.get("shot_number") or 0) == shot_number
                for s in (cand_plan.get("shots") or [])
            ):
                target_bucket = cand_bkt
                break
    plan = _get_bucket_plan(top_plan, target_bucket) or dict(top_plan)
    shots = [dict(s) for s in (plan.get("shots") or [])]
    target = next((s for s in shots if int(s.get("shot_number") or 0) == shot_number), None)
    if target is None:
        raise DomainValidationError(f"Shot {shot_number} not found in {target_bucket} lane.")

    if str(plan.get("pipeline_status") or "").lower() in {"paused", "cancelled"} or target.get("status") == "cancelled":
        return {
            "status": "cancelled_superseded",
            "story_id": str(story.id),
            "style_bucket": target_bucket,
            "shot_number": shot_number,
        }

    # Race-safe guard: if Agnes or ZSky already WON this shot while Kaggle/Colab rendered, discard cleanly!
    if target.get("clip_url") and (plan.get("race_mode") or target.get("winner_provider")):
        return {
            "status": "cancelled_already_won",
            "story_id": str(story.id),
            "shot_number": shot_number,
            "winner": target.get("winner_provider") or target.get("provider"),
        }

    clip_url = _with_cache_bust(
        await storage.upload_bytes(
            path=f"stories/{story.id}/clips/{target_bucket}/shot-{shot_number:02d}.mp4",
            data=mp4_bytes,
            content_type="video/mp4",
        )
    )
    if plan.get("race_mode"):
        _win_race_shot(
            target,
            winner="selfhost_gpu",
            model=settings.gpu_worker_model,
            clip_url=clip_url,
        )
    else:
        target["clip_url"] = clip_url
        target["status"] = "completed"
        target["error"] = None
    updated_bucket_plan = {**plan, "shots": shots}
    story.video_reel_plan = _save_bucket_plan(top_plan, target_bucket, updated_bucket_plan)
    await db.flush()

    all_done = all(s.get("clip_url") or s.get("gif_url") for s in shots)
    if all_done and target_bucket == _reel_bucket(top_plan) and not updated_bucket_plan.get("video_url"):
        await _maybe_auto_render_mp4(db, storage=storage, story=story)

    return {
        "status": "completed",
        "story_id": str(story.id),
        "style_bucket": target_bucket,
        "shot_number": shot_number,
        "clip_url": clip_url,
        "all_done": all_done,
        "video_url": updated_bucket_plan.get("video_url") or story.video_url,
    }


async def fail_worker_shot(
    db: AsyncSession,
    *,
    story_id: uuid.UUID,
    shot_number: int,
    error_message: str,
    style_bucket: str = "all",
) -> dict[str, Any]:
    """Record a shot failure from headless Kaggle/Colab inside its OWN lane (`2d` or `3d`)."""
    stmt = select(Story).where(Story.id == story_id).with_for_update()
    story = (await db.execute(stmt)).scalar_one_or_none()
    if story is None:
        raise DomainValidationError(f"Story '{story_id}' not found.")

    top_plan = dict(story.video_reel_plan or {})
    normalized_bucket = (style_bucket or "all").strip().lower()
    target_bucket = _reel_bucket(top_plan)
    scan_order = (
        [normalized_bucket] + [b for b in ("3d", "2d") if b != normalized_bucket]
        if normalized_bucket in {"2d", "3d"}
        else ["3d", "2d"]
    )
    matched_running = False
    for cand_bkt in scan_order:
        cand_plan = _get_bucket_plan(top_plan, cand_bkt)
        if not cand_plan:
            continue
        cand_shot = next(
            (s for s in (cand_plan.get("shots") or []) if int(s.get("shot_number") or 0) == shot_number),
            None,
        )
        if cand_shot and not cand_shot.get("clip_url") and cand_shot.get("status") == "running":
            target_bucket = cand_bkt
            matched_running = True
            break
    if not matched_running:
        for cand_bkt in scan_order:
            cand_plan = _get_bucket_plan(top_plan, cand_bkt)
            if cand_plan and any(
                int(s.get("shot_number") or 0) == shot_number
                for s in (cand_plan.get("shots") or [])
            ):
                target_bucket = cand_bkt
                break
    plan = _get_bucket_plan(top_plan, target_bucket) or dict(top_plan)
    shots = [dict(s) for s in (plan.get("shots") or [])]
    target = next((s for s in shots if int(s.get("shot_number") or 0) == shot_number), None)
    if target is None:
        raise DomainValidationError(f"Shot {shot_number} not found in {target_bucket} lane.")

    if target.get("clip_url"):
        return {"status": "ignored_already_won", "winner": target.get("winner_provider") or target.get("provider")}

    if plan.get("race_mode"):
        attempts = dict(target.get("attempts") or {})
        gpu_att = dict(attempts.get("selfhost_gpu") or {})
        retries = int(gpu_att.get("retry_count") or 0)
        if retries < _MAX_CLIP_RETRIES:
            gpu_att.update({"status": "pending", "retry_count": retries + 1, "error": error_message[:250]})
        else:
            gpu_att.update({"status": "failed", "error": error_message[:400]})
        attempts["selfhost_gpu"] = gpu_att
        target["attempts"] = attempts
        story.video_reel_plan = _save_bucket_plan(top_plan, target_bucket, {**plan, "shots": shots})
        await db.flush()
        return {"status": gpu_att["status"], "retry_count": gpu_att.get("retry_count", 0), "error": gpu_att.get("error")}

    retries = int(target.get("retry_count") or 0)
    if retries < _MAX_CLIP_RETRIES:
        target["retry_count"] = retries + 1
        target["status"] = "pending"
        target["error"] = f"Retrying ({retries + 1}/{_MAX_CLIP_RETRIES}): {error_message[:250]}"
    else:
        target["status"] = "failed"
        target["error"] = error_message[:400]

    story.video_reel_plan = _save_bucket_plan(top_plan, target_bucket, {**plan, "shots": shots})
    await db.flush()
    return {
        "status": target["status"],
        "retry_count": target.get("retry_count", 0),
        "error": target.get("error"),
    }


async def _on_video_stitch_completed(
    db: AsyncSession,
    story: Story,
    video_url: str,
) -> None:
    """Post-stitch hook: snapshot onto Episode, email owner once, and auto-schedule if opted in."""
    reel_plan = dict(story.video_reel_plan or {})
    ap = dict(story.autopilot_plan or {})
    target_ep = int(reel_plan.get("episode_number") or ap.get("active_episode") or 1)
    try:
        await snapshot_story_to_episode(db, story, episode_number=target_ep)
    except Exception as snap_exc:
        logger.debug("Episode snapshot skipped for story %s ep %d: %s", story.id, target_ep, snap_exc)
    changed_reel = False
    changed_ap = False

    # 1. Video-ready email notification (guarded against duplicate sends per final URL).
    if story.owner_email and reel_plan.get("notified_video_url") != video_url:
        sent = await send_video_ready_email(
            to_email=story.owner_email,
            story_title=story.title,
            story_id=str(story.id),
            video_url=video_url,
            thumbnail_url=story.thumbnail_url,
        )
        if sent:
            reel_plan["notified_video_url"] = video_url
            changed_reel = True

    # 2. Autopilot -> Auto-Schedule loop (inserts ReleaseItem rows once per final URL).
    if ap.get("auto_schedule") and ap.get("notified_auto_schedule_url") != video_url and story.owner_id:
        raw_platforms = list(ap.get("target_platforms") or [])
        valid_platforms = [
            p for p in raw_platforms if p in {"youtube", "instagram", "facebook"}
        ] or ["youtube", "instagram"]
        meta_pack = dict(ap.get("social_metadata") or {})
        base_title = str(meta_pack.get("title") or story.title or "StoryFlow Episode").strip()
        base_desc = str(meta_pack.get("description") or story.synopsis or "").strip()
        base_tags = list(meta_pack.get("tags") or [])
        active_ep = int(ap.get("active_episode") or 1)
        scheduled_at = datetime.now(UTC) + timedelta(hours=2)

        for plat_key in valid_platforms:
            if plat_key == "youtube":
                plat_meta: dict[str, Any] = {
                    "title": base_title[:100],
                    "description": base_desc[:5000],
                    "tags": base_tags[:15],
                    "category_id": "1",
                    "privacy_status": "public",
                    "made_for_kids": False,
                    "is_short": True,
                    "thumbnail_url": story.thumbnail_url,
                }
            elif plat_key == "instagram":
                plat_meta = {
                    "caption": (str(meta_pack.get("hook_caption") or base_title) + ("\n\n" + base_desc if base_desc else "")).strip()[:2200],
                    "hashtags": base_tags[:20],
                    "share_to_feed": True,
                    "cover_url": story.thumbnail_url,
                }
            else:
                plat_meta = {
                    "title": base_title[:100],
                    "description": base_desc[:2200],
                    "hashtags": base_tags[:10],
                }
            db.add(
                ReleaseItem(
                    owner_id=story.owner_id,
                    owner_email=story.owner_email,
                    story_id=story.id,
                    account_id=None,
                    episode_number=active_ep,
                    platform=SocialPlatform(plat_key),
                    status=PublishStatus.SCHEDULED,
                    video_url=video_url,
                    thumbnail_url=story.thumbnail_url,
                    platform_meta=plat_meta,
                    scheduled_at=scheduled_at,
                    timezone="Asia/Kolkata",
                )
            )
        ap["notified_auto_schedule_url"] = video_url
        ap["auto_scheduled_at"] = scheduled_at.isoformat()
        changed_ap = True
        logger.info(
            "Auto-scheduled %d release(s) for story %s ep %d at %s",
            len(valid_platforms),
            story.id,
            active_ep,
            scheduled_at.isoformat(),
        )

    if changed_reel:
        story.video_reel_plan = reel_plan
    if changed_ap:
        story.autopilot_plan = ap
    if changed_reel or changed_ap:
        await db.flush()


async def advance_all_active_video_plans(
    db: AsyncSession,
    *,
    storage: MediaStorage,
    llm: LLMProvider | None = None,
    image_provider: ImageProvider | None = None,
    audio_provider: AudioProvider | None = None,
    sfx_provider: SFXProvider | None = None,
    video_provider: VideoProvider | None = None,
) -> dict[str, Any]:
    """Cron tick helper: advance active video queues AND stale autopilot runs (closed tabs)."""
    await _refresh_worker_heartbeat(db)
    stmt = select(Story).where(Story.video_reel_plan.isnot(None))
    stories = list((await db.execute(stmt)).scalars().all())
    advanced = 0
    advanced_autopilot = 0
    errors: list[str] = []
    agnes_prov = AgnesVideoProvider(settings)
    zsky_prov = ZSkyVideoProvider(settings)

    for story in stories:
        plan = dict(story.video_reel_plan or {})
        locked = str(plan.get("locked_provider") or plan.get("provider") or "")
        shots = list(plan.get("shots") or [])
        has_unfinished = any(
            not (s.get("clip_url") or s.get("gif_url"))
            and s.get("status") in {"pending", "queued", "running"}
            for s in shots
        )
        if not has_unfinished:
            continue
        if plan.get("race_mode") or locked == "race":
            _, changed, errs = await _advance_race_plan(
                db, story=story, storage=storage, agnes_prov=agnes_prov, zsky_prov=zsky_prov
            )
            if changed:
                advanced += 1
            errors.extend(f"{story.id}: {e}" for e in errs)
        elif locked == "agnes" and settings.agnes_api_key.strip():
            _, changed, errs = await _advance_agnes_plan(
                db, story=story, storage=storage, agnes_prov=agnes_prov
            )
            if changed:
                advanced += 1
            errors.extend(f"{story.id}: {e}" for e in errs)
        elif locked == "zsky" and _is_zsky_configured(settings):
            _, changed, errs = await _advance_zsky_plan(
                db, story=story, storage=storage, zsky_prov=zsky_prov
            )
            if changed:
                advanced += 1
            errors.extend(f"{story.id}: {e}" for e in errs)

    # Resume up to 5 stale running autopilot pipelines when a user closed their tab.
    if (
        llm is not None
        and image_provider is not None
        and audio_provider is not None
        and sfx_provider is not None
        and video_provider is not None
    ):
        from storyverse.modules.autopilot import service as autopilot_service

        ap_stmt = select(Story).where(Story.autopilot_plan.isnot(None)).limit(25)
        ap_stories = list((await db.execute(ap_stmt)).scalars().all())
        now = datetime.now(UTC)
        for ap_story in ap_stories:
            if advanced_autopilot >= 5:
                break
            ap = dict(ap_story.autopilot_plan or {})
            if ap.get("status") != "running":
                continue
            updated_raw = ap.get("updated_at")
            if isinstance(updated_raw, str) and updated_raw:
                try:
                    dt = datetime.fromisoformat(updated_raw)
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=UTC)
                    if (now - dt).total_seconds() < 120:
                        continue
                except ValueError:
                    pass
            next_stages = autopilot_service.pick_next_eligible_stages(ap)
            if not next_stages:
                continue
            if not ap_story.owner_id:
                continue
            try:
                await autopilot_service.run_autopilot_step(
                    db,
                    story_id=ap_story.id,
                    owner_id=ap_story.owner_id,
                    owner_email=ap_story.owner_email,
                    llm=llm,
                    image_provider=image_provider,
                    audio_provider=audio_provider,
                    sfx_provider=sfx_provider,
                    video_provider=video_provider,
                    storage=storage,
                    requested_stage=next_stages[0],
                )
                advanced_autopilot += 1
            except Exception as exc:
                errors.append(f"autopilot {ap_story.id}: {str(exc)[:180]}")

    return {
        "advanced_stories": advanced,
        "advanced_autopilot": advanced_autopilot,
        "errors": errors[:20],
    }


def _director_shot_dimensions(aspect_ratio: str) -> tuple[int, int, str]:
    if aspect_ratio == "9:16":
        return 720, 1280, "9:16"
    if aspect_ratio == "1:1":
        return 1024, 1024, "1:1"
    return 1280, 720, "16:9"


_DIRECTOR_2D_NEGATIVE = (
    "photorealistic, 3d render, cgi, anime, manga, shiny eyes, shading, gradients, "
    "complex background, deformed hands, extra fingers, extra heads, floating head, "
    "headless body, missing head, cropped face, distorted anatomy, text, letters, "
    "numbers, words, speech bubbles, captions, watermark, logo, border, comic frame"
)


async def _generate_consistent_2d_frame(
    *,
    image_provider: ImageProvider,
    prompt: str,
    width: int,
    height: int,
    aspect_ratio: str,
    story_seed: int,
    anchor_bytes: bytes | None,
) -> ImageGenerationResult:
    """Generate one 2D webcomic frame anchored to Shot 1's style/characters when available."""
    if anchor_bytes is not None:
        ref_prompt = (
            "Keep the EXACT same simple flat 2D webcomic art style, black ink line thickness, "
            "round pale-cream head proportions, pastel color palette, and recurring character "
            f"designs from the reference image. New scene: {prompt}"
        )
        if isinstance(image_provider, AgnesImageProvider):
            try:
                return await image_provider.generate_with_references(
                    prompt=ref_prompt,
                    aspect_ratio=aspect_ratio,
                    width=width,
                    height=height,
                    reference_images=(bytes_to_data_uri(anchor_bytes),),
                )
            except Exception as ref_exc:
                logger.warning("Agnes 2D anchor ref failed (%s); falling back to seeded text-to-image.", ref_exc)
        elif isinstance(image_provider, CloudflareImageProvider):
            try:
                return await image_provider.generate_pose_frame(
                    prompt=ref_prompt,
                    width=width,
                    height=height,
                    input_image_bytes=anchor_bytes,
                )
            except Exception as ref_exc:
                logger.warning("Cloudflare 2D anchor ref failed (%s); falling back to seeded text-to-image.", ref_exc)

    return await image_provider.generate_image(
        ImageGenerationRequest(
            prompt=prompt,
            width=width,
            height=height,
            aspect_ratio=aspect_ratio,
            negative_prompt=_DIRECTOR_2D_NEGATIVE,
            seed=story_seed,
        )
    )


async def generate_director_2d_reel(
    db: AsyncSession,
    *,
    llm: LLMProvider | None,
    image_provider: ImageProvider | None = None,
    storage: MediaStorage | None = None,
    story_id: uuid.UUID,
    payload: Director2DGenerateRequest,
    owner_id: str,
) -> Director2DReelPlanResponse:
    """Plan a story-matched, character-locked 2D webcomic Canvas reel and generate shot artwork."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    episodes = await scripts_service.list_episodes(db, story.id)
    characters = await characters_service.list_characters(
        db,
        owner_id=owner_id,
        story_id=story.id,
    )

    plan = await plan_director_2d_reel(
        story,
        episodes,
        characters,
        llm=llm,
        aspect_ratio=payload.aspect_ratio,
        episode_number=payload.episode_number,
        target_shot_seconds=payload.target_shot_seconds,
        max_shots=payload.max_shots,
    )

    visual_failures: list[str] = []
    used_models: list[str] = []
    shots_list = list(plan.get("shots") or [])
    if payload.generate_artwork and image_provider is not None and storage is not None and shots_list:
        img_w, img_h, img_ar = _director_shot_dimensions(payload.aspect_ratio)
        story_seed = abs(hash(str(story.id))) % 1_000_000
        anchor_bytes: bytes | None = None

        # Step 1: Draw Shot 1 FIRST as the single visual style & character anchor for the entire reel!
        first_shot = shots_list[0]
        first_prompt = str(first_shot.get("image_prompt") or first_shot.get("visual_prompt") or "").strip()
        if first_prompt:
            try:
                img = await _generate_consistent_2d_frame(
                    image_provider=image_provider,
                    prompt=first_prompt,
                    width=img_w,
                    height=img_h,
                    aspect_ratio=img_ar,
                    story_seed=story_seed,
                    anchor_bytes=None,
                )
                used_models.append(img.model)
                anchor_bytes = img.data
                storage_path = f"stories/{story.id}/director-2d/shot-{int(first_shot['shot_number']):02d}.{img.extension}"
                first_shot["image_url"] = _with_cache_bust(
                    await storage.upload_bytes(
                        path=storage_path,
                        data=img.data,
                        content_type=img.content_type,
                    )
                )
            except Exception as exc:
                logger.warning("2D director Shot 1 anchor failed (%s).", exc)
                visual_failures.append(f"Shot 1: {exc}")

        # Step 2: Draw remaining shots in parallel, ALL anchored to Shot 1 for locked style/consistency!
        sem = asyncio.Semaphore(3)

        async def _draw_shot(shot: dict[str, Any]) -> None:
            async with sem:
                prompt = str(shot.get("image_prompt") or shot.get("visual_prompt") or "").strip()
                if not prompt:
                    return
                try:
                    img = await _generate_consistent_2d_frame(
                        image_provider=image_provider,
                        prompt=prompt,
                        width=img_w,
                        height=img_h,
                        aspect_ratio=img_ar,
                        story_seed=story_seed,
                        anchor_bytes=anchor_bytes,
                    )
                    used_models.append(img.model)
                    storage_path = (
                        f"stories/{story.id}/director-2d/shot-{int(shot['shot_number']):02d}.{img.extension}"
                    )
                    shot["image_url"] = _with_cache_bust(
                        await storage.upload_bytes(
                            path=storage_path,
                            data=img.data,
                            content_type=img.content_type,
                        )
                    )
                except Exception as exc:
                    logger.warning(
                        "2D director shot %s artwork failed (%s); falling back to Canvas renderer.",
                        shot.get("shot_number"),
                        exc,
                    )
                    visual_failures.append(f"Shot {shot.get('shot_number')}: {exc}")

        if len(shots_list) > 1:
            await asyncio.gather(*[_draw_shot(s) for s in shots_list[1:]])

    plan["image_model"] = used_models[0] if used_models else None
    plan["visual_failures"] = visual_failures

    existing = dict(story.comic_reel_plan or {}) if isinstance(story.comic_reel_plan, dict) else {}
    existing["director_reel"] = plan
    story.comic_reel_plan = existing
    await db.flush()

    return Director2DReelPlanResponse(
        story_id=story.id,
        title=str(plan["title"]),
        genre=str(plan["genre"]),
        aspect_ratio=plan["aspect_ratio"],
        episode_number=plan.get("episode_number"),
        exact_sync=bool(plan.get("exact_sync", False)),
        directed_by_llm=bool(plan.get("directed_by_llm", False)),
        total_duration_seconds=float(plan.get("total_duration_seconds") or 0.0),
        character_style_sheet=str(plan.get("character_style_sheet") or ""),
        image_model=plan.get("image_model"),
        visual_failures=visual_failures,
        cast=[Director2DCastMember.model_validate(c) for c in plan.get("cast", [])],
        shots=[Director2DShotResponse.model_validate(s) for s in plan.get("shots", [])],
    )


async def redirect_director_2d_shot(
    db: AsyncSession,
    *,
    llm: LLMProvider | None,
    image_provider: ImageProvider | None = None,
    storage: MediaStorage | None = None,
    story_id: uuid.UUID,
    shot_number: int,
    payload: Director2DShotDirectRequest,
    owner_id: str,
) -> Director2DShotResponse:
    """Re-stage ONE 2D Canvas film shot (and redraw its webcomic artwork) from the edited prompt."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    characters = await characters_service.list_characters(
        db,
        owner_id=owner_id,
        story_id=story.id,
    )
    existing_root = dict(story.comic_reel_plan or {}) if isinstance(story.comic_reel_plan, dict) else {}
    director_reel = dict(existing_root.get("director_reel") or {}) if isinstance(existing_root.get("director_reel"), dict) else {}
    shots = list(director_reel.get("shots") or [])
    cast = list(director_reel.get("cast") or build_director_cast_sheet(characters, story.genre.value))

    target_idx = next(
        (i for i, s in enumerate(shots) if int(s.get("shot_number") or 0) == shot_number),
        None,
    )
    base_shot = (
        dict(shots[target_idx])
        if target_idx is not None
        else dict(payload.current_shot or {"shot_number": shot_number})
    )
    if payload.dialogue is not None:
        base_shot["dialogue"] = payload.dialogue

    updated = await redirect_single_shot_from_prompt(
        prompt=payload.prompt,
        shot=base_shot,
        story_genre=story.genre.value,
        cast=cast,
        llm=llm,
    )

    if payload.generate_artwork and image_provider is not None and storage is not None:
        aspect_ratio = str(director_reel.get("aspect_ratio") or "16:9")
        img_w, img_h, img_ar = _director_shot_dimensions(aspect_ratio)
        img_prompt = str(updated.get("image_prompt") or updated.get("visual_prompt") or "").strip()
        if img_prompt:
            story_seed = abs(hash(str(story.id))) % 1_000_000
            anchor_bytes: bytes | None = None
            if shot_number != 1 and shots:
                anchor_url = shots[0].get("image_url")
                if isinstance(anchor_url, str) and anchor_url.strip():
                    try:
                        anchor_bytes = await _read_media_bytes(anchor_url)
                    except Exception:
                        anchor_bytes = None
            try:
                img = await _generate_consistent_2d_frame(
                    image_provider=image_provider,
                    prompt=img_prompt,
                    width=img_w,
                    height=img_h,
                    aspect_ratio=img_ar,
                    story_seed=story_seed,
                    anchor_bytes=anchor_bytes,
                )
                storage_path = f"stories/{story.id}/director-2d/shot-{shot_number:02d}.{img.extension}"
                updated["image_url"] = _with_cache_bust(
                    await storage.upload_bytes(
                        path=storage_path,
                        data=img.data,
                        content_type=img.content_type,
                    )
                )
            except Exception as exc:
                logger.warning(
                    "2D director shot %s artwork redraw failed (%s); kept prior artwork/fallback.",
                    shot_number,
                    exc,
                )

    if target_idx is not None:
        shots[target_idx] = updated
        director_reel["shots"] = shots
        existing_root["director_reel"] = director_reel
        story.comic_reel_plan = existing_root
        await db.flush()

    return Director2DShotResponse.model_validate(updated)
