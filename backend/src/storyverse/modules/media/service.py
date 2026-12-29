"""Business logic for generating story thumbnails, character images, and full story audio."""

from __future__ import annotations

import asyncio
import os
import time
import uuid
from typing import Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.config import settings
from storyverse.core.exceptions import DomainValidationError
from storyverse.integrations.audio.base import AudioProvider, AudioSynthesisRequest
from storyverse.integrations.image.base import ImageGenerationRequest, ImageProvider
from storyverse.integrations.image.cloudflare import CloudflareImageProvider
from storyverse.integrations.llm.base import LLMProvider
from storyverse.integrations.sfx import SFXProvider, is_ffmpeg_available
from storyverse.integrations.storage.base import MediaStorage
from storyverse.integrations.video import VideoClipRequest, VideoProvider
from storyverse.core.exceptions import MediaConfigurationError
import httpx
from storyverse.modules.characters import service as characters_service
from storyverse.modules.characters.models import Character, CharacterSource
from storyverse.modules.characters.schemas import CharacterResponse
from storyverse.modules.jobs import service as jobs_service
from storyverse.modules.jobs.models import JobType
from storyverse.modules.media.comic_reel import plan_comic_reel
from storyverse.modules.media.video_reel import (
    FREE_PLAN_MAX_VIDEO_SECONDS,
    VideoAspectRatio,
    build_fallback_timeline,
    filter_timeline_for_free_plan,
    get_generation_dims,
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
)
from storyverse.modules.media.sound_design import (
    plan_scene_sounds_heuristic,
    synthesize_episodes_with_sound_design,
)
from storyverse.modules.scripts import service as scripts_service
from storyverse.modules.stories import service as stories_service
from storyverse.modules.stories.models import Story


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
        bool(settings.cloudflare_account_id.strip() and settings.cloudflare_api_token.strip())
        if img_name == "cloudflare"
        else False
    )
    audio_configured = (
        bool(settings.deepgram_api_key.strip())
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
    """Generate and persist a single cover thumbnail image for a story."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    prompt = build_thumbnail_prompt(
        story,
        style=payload.style,
        custom_prompt=payload.prompt,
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
        image = await image_provider.generate_image(
            ImageGenerationRequest(
                prompt=prompt,
                width=1280,
                height=720,
                aspect_ratio="16:9",
                steps=payload.steps,
            )
        )
        storage_path = f"stories/{story.id}/thumbnail.{image.extension}"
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

    story.thumbnail_url = public_url
    story.thumbnail_prompt = prompt
    await db.flush()

    await jobs_service.complete_job(
        db,
        job,
        result={
            "thumbnail_url": public_url,
            "model": image.model,
            "storage": storage.provider_name,
        },
    )
    return ThumbnailGenerateResponse(
        job_id=job.id,
        story_id=story.id,
        thumbnail_url=public_url,
        prompt=prompt,
        provider=image.provider,
        model=image.model,
    )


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
        if key in by_name:
            continue
        description = str(arc.get("arc") or "").strip() or None
        char = Character(
            owner_id=owner_id,
            owner_email=owner_email,
            story_id=story.id,
            name=name[:120],
            source=CharacterSource.AI_GENERATED,
            description=description,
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
    mode: Literal["multi_voice", "narrator"] = payload.mode
    scripted_episodes = [ep for ep in sorted(episodes, key=lambda e: e.episode_number) if ep.script_scenes]
    use_sfx = bool(payload.include_sfx and sfx_provider is not None and scripted_episodes)

    segments = build_story_speech_segments(
        story,
        episodes,
        characters,
        narrator_voice=narrator_voice,
        multi_voice=(mode == "multi_voice"),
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
                include_title=True,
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
    mode: Literal["multi_voice", "narrator"] = payload.mode
    use_sfx = bool(payload.include_sfx and sfx_provider is not None and episode.script_scenes)

    segments = build_episode_speech_segments(
        episode,
        characters=characters,
        narrator_voice=narrator_voice,
        multi_voice=(mode == "multi_voice"),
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

    async def _gen_panel(panel: dict) -> None:
        async with semaphore:
            try:
                img = await image_provider.generate_image(
                    ImageGenerationRequest(
                        prompt=str(panel["image_prompt"]),
                        width=1024,
                        height=1024,
                        aspect_ratio="1:1",
                        steps=payload.steps,
                    )
                )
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

    plan["provider"] = image_provider.provider_name
    plan["model"] = image_provider.model_name
    story.comic_reel_plan = plan
    await db.flush()

    await jobs_service.complete_job(
        db,
        job,
        result={
            "panel_count": len(plan["panels"]),
            "generated": sum(1 for p in plan["panels"] if p.get("image_url")),
            "failures": len(failures),
        },
    )

    return ComicReelPlanResponse(
        story_id=story.id,
        hook_banner=str(plan["hook_banner"]),
        punchline_banner=str(plan["punchline_banner"]),
        visual_style=plan["visual_style"],
        layout=plan["layout"],
        total_duration_seconds=float(plan.get("total_duration_seconds") or 16.0),
        panels=[ComicReelPanelResponse.model_validate(p) for p in plan["panels"]],
        provider=image_provider.provider_name,
        model=image_provider.model_name,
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

    prompt = payload.prompt.strip() if payload.prompt and payload.prompt.strip() else str(target["image_prompt"])
    img = await image_provider.generate_image(
        ImageGenerationRequest(
            prompt=prompt,
            width=1024,
            height=1024,
            aspect_ratio="1:1",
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
) -> tuple[bytes, str]:
    """Generate 2-3 consistent character pose frames (FLUX.2 klein) and stitch into a looping GIF."""
    frame_bytes: list[bytes] = []
    if isinstance(image_provider, CloudflareImageProvider):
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

    async def _build_shot(shot: dict) -> None:
        nonlocal model_used
        async with sem:
            try:
                gif_bytes, used = await _generate_shot_gif_bytes(
                    image_provider,
                    base_prompt=str(shot["base_prompt"]),
                    pose_edits=list(shot["pose_edits"]),
                    width=width,
                    height=height,
                    shot_duration_sec=float(shot.get("duration_sec") or payload.target_shot_seconds),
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
    """Stitch all animated GIF shots + exact subtitles + exact voice/SFX MP3 -> final H.264 MP4."""
    if not is_ffmpeg_available():
        raise MediaConfigurationError(
            "Rendering the final MP4 requires ffmpeg on the server. Rebuild Docker backend to enable it."
        )
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    plan = dict(story.video_reel_plan or {})
    shots = list(plan.get("shots") or [])
    ready_shots = [s for s in shots if s.get("clip_url") or s.get("gif_url")]
    if not ready_shots:
        raise DomainValidationError(
            "Generate video clips (or animated GIF shots) first before rendering the final MP4 video."
        )

    aspect_ratio: VideoAspectRatio = payload.aspect_ratio or plan.get("aspect_ratio") or "9:16"
    # Use the sliced plan timeline so burned subtitles match the 1-3 min Free Plan video!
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
        )
        storage_path = f"stories/{story.id}/video/final.mp4"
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
    total_dur = round(sum(d for _b, d, _e in shot_clips), 2)
    await db.flush()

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


async def get_gpu_worker_status(
    *,
    video_provider: VideoProvider,
) -> GPUWorkerStatusResponse:
    """Return live status of the configured Colab/Kaggle GPU worker (or paid Veo slot)."""
    health = await video_provider.check_health()
    return GPUWorkerStatusResponse(
        configured=health.configured,
        online=health.online,
        provider=health.provider,
        model=health.model,
        gpu_name=health.gpu_name,
        queue_size=health.queue_size,
        error=health.error,
    )


def _clip_dims(aspect_ratio: str) -> tuple[int, int]:
    """Return T4-friendly dimensions divisible by 32 for LTX-Video & Wan2.1."""
    if aspect_ratio == "9:16":
        return 480, 704
    if aspect_ratio == "1:1":
        return 512, 512
    return 704, 480


def _to_video_plan_response(
    story: Story,
    plan: dict,
    failures: list[str] | None = None,
) -> VideoReelPlanResponse:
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
        failures=failures or [],
    )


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
    """Free Plan: Generate optional I2V keyframes (Cloudflare) & queue real AI video clips on Colab/Kaggle GPU."""
    health = await video_provider.check_health()
    if not health.online:
        raise MediaConfigurationError(
            health.error
            or "GPU video worker is offline. Start notebooks/storyverse_gpu_worker.ipynb on Kaggle or Colab."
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
    shots = group_timeline_into_shots(
        timeline,
        target_shot_seconds=payload.target_shot_seconds,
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
    )

    width, height = _clip_dims(payload.aspect_ratio)
    gen_w, gen_h = get_generation_dims(payload.aspect_ratio)

    job = await jobs_service.create_running_job(
        db,
        job_type=JobType.VIDEO_GENERATION,
        provider=video_provider.provider_name,
        story_id=story.id,
        owner_id=owner_id,
        owner_email=owner_email,
        payload={
            "mode": "ai_video_async",
            "model": health.model,
            "shot_count": len(shots),
            "use_keyframe_i2v": payload.use_keyframe_i2v,
        },
    )

    failures: list[str] = []
    sem = asyncio.Semaphore(3)

    async def _submit_one(shot: dict) -> None:
        async with sem:
            try:
                keyframe_bytes: bytes | None = None
                if payload.use_keyframe_i2v:
                    if isinstance(image_provider, CloudflareImageProvider):
                        kf = await image_provider.generate_pose_frame(
                            prompt=str(shot["base_prompt"]),
                            width=gen_w,
                            height=gen_h,
                            input_image_bytes=None,
                        )
                    else:
                        kf = await image_provider.generate_image(
                            ImageGenerationRequest(
                                prompt=str(shot["base_prompt"]),
                                width=gen_w,
                                height=gen_h,
                                aspect_ratio=payload.aspect_ratio,
                            )
                        )
                    keyframe_bytes = kf.data
                    kf_path = f"stories/{story.id}/clips/keyframe-{int(shot['shot_number']):02d}.{kf.extension}"
                    shot["keyframe_url"] = _with_cache_bust(
                        await storage.upload_bytes(
                            path=kf_path,
                            data=kf.data,
                            content_type=kf.content_type,
                        )
                    )

                motion_hint = (shot.get("pose_edits") or [""])[0]
                full_prompt = (
                    f"{shot['base_prompt']} Smooth natural cinematic video motion. {motion_hint}".strip()[:650]
                )
                sub = await video_provider.submit_clip(
                    VideoClipRequest(
                        prompt=full_prompt,
                        width=width,
                        height=height,
                        duration_seconds=min(5.5, max(2.5, float(shot.get("duration_sec") or 4.5))),
                        fps=24,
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
    plan = {
        "aspect_ratio": payload.aspect_ratio,
        "visual_style": payload.visual_style,
        "poses_per_shot": 1,
        "target_shot_seconds": payload.target_shot_seconds,
        "episode_number": payload.episode_number,
        "capped_to_free_limit": was_capped,
        "exact_sync": exact_sync,
        "total_duration_seconds": total_dur,
        "shots": shots,
        "timeline": timeline,
        "provider": video_provider.provider_name,
        "model": health.model,
    }
    story.video_reel_plan = plan
    await db.flush()

    submitted_count = sum(1 for s in shots if s.get("external_job_id"))
    await jobs_service.complete_job(
        db,
        job,
        result={"submitted": submitted_count, "failed": len(failures), "model": health.model},
    )
    return _to_video_plan_response(story, plan, failures)


async def poll_ai_video_shots(
    db: AsyncSession,
    *,
    video_provider: VideoProvider,
    storage: MediaStorage,
    story_id: uuid.UUID,
    owner_id: str,
) -> VideoReelPlanResponse:
    """Poll queued/running GPU worker shots and persist finished MP4 clips locally/Supabase."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    plan = dict(story.video_reel_plan or {})
    shots = [dict(s) for s in (plan.get("shots") or [])]
    if not shots:
        raise DomainValidationError("No video shots have been submitted yet.")

    changed = False
    failures: list[str] = []
    for shot in shots:
        ext_id = shot.get("external_job_id")
        cur_status = shot.get("status") or "pending"
        if not ext_id or cur_status in {"completed", "failed"}:
            continue
        try:
            st = await video_provider.get_status(str(ext_id))
            if st.status == "completed":
                mp4_bytes = await video_provider.download_clip(str(ext_id))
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
        plan["shots"] = shots
        story.video_reel_plan = plan
        await db.flush()

    return _to_video_plan_response(story, plan, failures)


async def regenerate_ai_video_shot(
    db: AsyncSession,
    *,
    video_provider: VideoProvider,
    story_id: uuid.UUID,
    shot_number: int,
    owner_id: str,
) -> VideoReelPlanResponse:
    """Re-submit one shot to the GPU worker using its existing keyframe & prompt."""
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    plan = dict(story.video_reel_plan or {})
    shots = [dict(s) for s in (plan.get("shots") or [])]
    target = next((s for s in shots if int(s.get("shot_number") or 0) == shot_number), None)
    if target is None:
        raise DomainValidationError(f"Shot {shot_number} not found.")

    width, height = _clip_dims(str(plan.get("aspect_ratio") or "16:9"))
    keyframe_bytes = await _read_media_bytes(str(target["keyframe_url"])) if target.get("keyframe_url") else None
    motion_hint = (target.get("pose_edits") or [""])[0]
    full_prompt = f"{target.get('base_prompt', '')} Smooth natural cinematic video motion. {motion_hint}".strip()[:650]

    sub = await video_provider.submit_clip(
        VideoClipRequest(
            prompt=full_prompt,
            width=width,
            height=height,
            duration_seconds=min(5.5, max(2.5, float(target.get("duration_sec") or 4.5))),
            fps=24,
            image_bytes=keyframe_bytes,
        )
    )
    target["external_job_id"] = sub.external_job_id
    target["status"] = sub.status
    target["error"] = None
    target["clip_url"] = None
    plan["shots"] = shots
    story.video_reel_plan = plan
    await db.flush()
    return _to_video_plan_response(story, plan)
