"""Pydantic request/response schemas for media generation endpoints."""

from __future__ import annotations

import uuid
from typing import Any, Literal

from pydantic import BaseModel, Field

from storyverse.modules.characters.schemas import CharacterResponse


class VoiceOptionResponse(BaseModel):
    id: str
    label: str
    gender: str
    style: str
    provider: str
    language: str = "en"


class MediaConfigResponse(BaseModel):
    image_provider: str
    image_model: str
    image_configured: bool
    audio_provider: str
    audio_default_voice: str
    audio_configured: bool
    storage_provider: str
    storage_configured: bool
    video_provider: str | None = None
    video_enabled: bool = False


class ThumbnailGenerateRequest(BaseModel):
    prompt: str | None = Field(default=None, max_length=2000)
    style: str = Field(default="2d_animation", max_length=64)
    steps: int | None = Field(default=None, ge=1, le=8)
    episode_number: int | None = Field(default=None, ge=1, le=50)


class ThumbnailGenerateResponse(BaseModel):
    job_id: uuid.UUID
    story_id: uuid.UUID
    thumbnail_url: str
    prompt: str
    provider: str
    model: str
    episode_number: int | None = None


class ThumbnailApproveResponse(BaseModel):
    story_id: uuid.UUID
    thumbnail_url: str
    approved: bool = True


class CharacterImageGenerateRequest(BaseModel):
    prompt: str | None = Field(default=None, max_length=2000)
    style: str = Field(default="2d_animation", max_length=64)
    steps: int | None = Field(default=None, ge=1, le=8)


class CharacterImageGenerateResponse(BaseModel):
    job_id: uuid.UUID
    character: CharacterResponse
    prompt: str
    provider: str
    model: str


class StoryCharactersImagesGenerateRequest(BaseModel):
    style: str = Field(default="2d_animation", max_length=64)
    sync_from_outline: bool = True
    overwrite: bool = False
    steps: int | None = Field(default=None, ge=1, le=8)


class CharacterImageFailure(BaseModel):
    character_id: uuid.UUID
    name: str
    error: str


class StoryCharactersImagesGenerateResponse(BaseModel):
    story_id: uuid.UUID
    generated_count: int
    skipped_count: int
    characters: list[CharacterResponse]
    failures: list[CharacterImageFailure] = Field(default_factory=list)
    provider: str
    model: str


class StoryAudioGenerateRequest(BaseModel):
    voice: str | None = Field(default=None, max_length=128)
    mode: Literal["multi_voice", "narrator"] = "multi_voice"
    include_sfx: bool = True
    dialogue_only: bool = True


class StoryAudioGenerateResponse(BaseModel):
    job_id: uuid.UUID
    story_id: uuid.UUID
    audio_url: str
    duration_seconds: float
    voice: str
    mode: Literal["multi_voice", "narrator"]
    character_count: int
    chunk_count: int
    provider: str
    model: str
    sfx_provider: str | None = None
    sfx_count: int = 0
    ambience_beds: list[str] = Field(default_factory=list)


class EpisodeAudioGenerateRequest(BaseModel):
    voice: str | None = Field(default=None, max_length=128)
    mode: Literal["multi_voice", "narrator"] = "multi_voice"
    include_sfx: bool = True
    dialogue_only: bool = True


class EpisodeAudioGenerateResponse(BaseModel):
    job_id: uuid.UUID
    story_id: uuid.UUID
    episode_id: uuid.UUID
    episode_number: int
    audio_url: str
    duration_seconds: float
    voice: str
    mode: Literal["multi_voice", "narrator"]
    character_count: int
    chunk_count: int
    provider: str
    model: str
    sfx_provider: str | None = None
    sfx_count: int = 0
    ambience_beds: list[str] = Field(default_factory=list)


class SFXCueItemResponse(BaseModel):
    sfx_type: str
    prompt: str
    anchor: str
    duration_seconds: float


class SceneSoundCueResponse(BaseModel):
    scene_number: int
    ambience: str
    cues: list[SFXCueItemResponse] = Field(default_factory=list)


class EpisodeSoundCueResponse(BaseModel):
    episode_number: int
    scenes: list[SceneSoundCueResponse] = Field(default_factory=list)


class ComicReelPanelResponse(BaseModel):
    panel_number: int
    scene_number: int = 1
    image_prompt: str
    image_url: str | None = None
    caption: str
    speaker: str = "NARRATOR"
    stamp_text: str | None = None
    stamp_tone: Literal["red", "gold", "green"] | None = None
    archetype: str | None = None
    speech_bubble: str | None = None
    metric_text: str | None = None
    theme: Literal["warm", "cool"] | None = None
    prop: Literal["boomerang", "prism", "scroll", "key"] | None = None
    effect: Literal["stamp_slam", "dust_puff", "sparkles", "shake", "dizzy", "pan_zoom"] = "pan_zoom"
    camera: Literal["zoom_in", "zoom_out", "pan_left", "pan_right"] = "zoom_in"
    weight: float = 1.0
    duration_seconds: float = 4.0
    start_sec: float | None = None
    end_sec: float | None = None


class ComicReelPlanResponse(BaseModel):
    story_id: uuid.UUID
    hook_banner: str
    punchline_banner: str
    visual_style: Literal["comic_explainer", "storybook_2d", "2d_animation", "3d_animation", "real_person"] = "comic_explainer"
    layout: Literal["split_2panel", "single"] = "split_2panel"
    character_style_sheet: str | None = None
    exact_sync: bool = False
    total_duration_seconds: float = 16.0
    panels: list[ComicReelPanelResponse] = Field(default_factory=list)
    provider: str = "cloudflare"
    model: str = ""
    failures: list[str] = Field(default_factory=list)


class ComicReelGenerateRequest(BaseModel):
    panel_count: int = Field(default=8, ge=2, le=24)
    visual_style: Literal["comic_explainer", "storybook_2d", "2d_animation", "3d_animation", "real_person"] = "comic_explainer"
    layout: Literal["split_2panel", "single"] = "split_2panel"
    hook_banner: str | None = Field(default=None, max_length=90)
    steps: int | None = Field(default=None, ge=1, le=8)


class ComicReelPanelRegenerateRequest(BaseModel):
    prompt: str | None = Field(default=None, max_length=1200)
    steps: int | None = Field(default=None, ge=1, le=8)


class Director2DCastMember(BaseModel):
    id: str
    name: str
    role: Literal["lead", "other"] = "lead"
    skin_tone: str = "#e0ae88"
    hair_style: str = "short_spiky"
    hair_color: str = "#1f1b18"
    eye_color: str = "#243038"
    outfit_color: str = "#d95b38"
    accent_color: str = "#f3c15b"
    glasses: bool = False
    mustache: bool = False
    beard: bool = False
    has_scarf: bool = False
    height_scale: float = 1.0


class Director2DShotResponse(BaseModel):
    shot_number: int
    episode_number: int = 1
    scene_number: int = 1
    start_sec: float = 0.0
    end_sec: float = 4.5
    duration_sec: float = 4.5
    speaker: str = "NARRATOR"
    speaker_role: Literal["lead", "other", "narrator"] = "narrator"
    dialogue: str = ""
    scene_context: str = ""
    visual_prompt: str = ""
    environment: str = "home_living"
    time_of_day: str = "golden_hour"
    camera_shot: str = "medium_two_shot"
    camera_motion: str = "push_in"
    atmosphere: str = "none"
    lead_visible: bool = True
    other_visible: bool = True
    lead_emotion: str = "neutral"
    other_emotion: str = "neutral"
    lead_action: str = "idle_talk"
    other_action: str = "idle_talk"
    lead_prop: str = "none"
    other_prop: str = "none"
    accent_fx: str = "none"
    transition_in: str = "fade"
    sfx_cue: str = "none"
    banner_text: str | None = None
    image_url: str | None = None
    image_prompt: str = ""
    story_props: list[str] = Field(default_factory=list)
    overlay_effect: str = "none"
    stamp_text: str | None = None
    stamp_tone: Literal["red", "gold", "green"] = "red"
    speech_bubble: str | None = None
    metric_text: str | None = None


class Director2DReelPlanResponse(BaseModel):
    story_id: uuid.UUID
    title: str
    genre: str
    aspect_ratio: Literal["9:16", "16:9", "1:1"] = "9:16"
    episode_number: int | None = None
    exact_sync: bool = False
    directed_by_llm: bool = False
    total_duration_seconds: float = 0.0
    character_style_sheet: str = ""
    image_model: str | None = None
    visual_failures: list[str] = Field(default_factory=list)
    cast: list[Director2DCastMember] = Field(default_factory=list)
    shots: list[Director2DShotResponse] = Field(default_factory=list)


class Director2DGenerateRequest(BaseModel):
    aspect_ratio: Literal["9:16", "16:9", "1:1"] = "9:16"
    episode_number: int | None = Field(default=None, ge=1)
    target_shot_seconds: float = Field(default=4.5, ge=2.5, le=12.0)
    max_shots: int = Field(default=36, ge=2, le=40)
    generate_artwork: bool = True


class Director2DShotDirectRequest(BaseModel):
    prompt: str = Field(min_length=3, max_length=600)
    dialogue: str | None = Field(default=None, max_length=300)
    current_shot: dict[str, Any] | None = None
    generate_artwork: bool = True


class AudioTimelineBeatResponse(BaseModel):
    beat_index: int
    episode_number: int = 1
    scene_number: int = 1
    anchor: str = "opening"
    speaker: str = "NARRATOR"
    text: str
    start_sec: float
    end_sec: float
    duration_sec: float


class VideoReelShotResponse(BaseModel):
    shot_number: int
    episode_number: int = 1
    scene_number: int = 1
    start_sec: float
    end_sec: float
    duration_sec: float
    speaker: str = "NARRATOR"
    caption: str
    beat_indices: list[int] = Field(default_factory=list)
    gif_url: str | None = None
    clip_url: str | None = None
    keyframe_url: str | None = None
    external_job_id: str | None = None
    output_url: str | None = None
    provider: str | None = None
    retry_count: int = 0
    status: Literal["pending", "queued", "running", "completed", "failed"] = "pending"
    error: str | None = None
    base_prompt: str = ""
    pose_edits: list[str] = Field(default_factory=list)


class VideoReelPlanResponse(BaseModel):
    story_id: uuid.UUID
    aspect_ratio: Literal["9:16", "16:9", "1:1"] = "9:16"
    visual_style: Literal["comic_explainer", "2d_anime", "2d_cartoon", "3d_animation", "real_person"] = "comic_explainer"
    poses_per_shot: int = 2
    target_shot_seconds: float = 4.5
    episode_number: int | None = None
    capped_to_free_limit: bool = False
    exact_sync: bool = True
    total_duration_seconds: float = 0.0
    shots: list[VideoReelShotResponse] = Field(default_factory=list)
    timeline: list[AudioTimelineBeatResponse] = Field(default_factory=list)
    video_url: str | None = None
    provider: str = "cloudflare"
    model: str = ""
    locked_provider: str | None = None
    locked_model: str | None = None
    pipeline_status: str = "idle"
    status_message: str | None = None
    next_submit_at: str | None = None
    auto_started_kaggle: bool = False
    can_resume: bool = False
    failures: list[str] = Field(default_factory=list)
    variants: dict[str, Any] = Field(default_factory=dict)


class VideoReelGenerateRequest(BaseModel):
    aspect_ratio: Literal["9:16", "16:9", "1:1"] = "9:16"
    visual_style: Literal["comic_explainer", "2d_anime", "2d_cartoon", "3d_animation", "real_person"] = "3d_animation"
    target_shot_seconds: float = Field(default=4.5, ge=2.5, le=12.0)
    max_shots: int = Field(default=60, ge=2, le=60)
    poses_per_shot: int = Field(default=2, ge=2, le=3)
    episode_number: int | None = Field(default=None, ge=1)


class VideoReelShotRegenerateRequest(BaseModel):
    base_prompt: str | None = Field(default=None, max_length=1200)
    poses_per_shot: int = Field(default=2, ge=2, le=3)


class VideoRenderRequest(BaseModel):
    aspect_ratio: Literal["9:16", "16:9", "1:1"] | None = None
    include_subtitles: bool = True
    style_bucket: Literal["2d", "3d"] | None = None


class VideoRenderResponse(BaseModel):
    job_id: uuid.UUID
    story_id: uuid.UUID
    video_url: str = ""
    duration_seconds: float
    aspect_ratio: Literal["9:16", "16:9", "1:1"]
    shot_count: int
    status: Literal["completed", "queued_remote_stitch"] = "completed"
    message: str | None = None


class GPUWorkerStatusResponse(BaseModel):
    configured: bool
    online: bool
    provider: str
    model: str
    gpu_name: str | None = None
    queue_size: int = 0
    error: str | None = None
    agnes_configured: bool = False
    zsky_configured: bool = False
    zsky_mode: str | None = None
    kaggle_configured: bool = False
    kaggle_headless_online: bool = False
    kaggle_kernel_status: str | None = None
    kaggle_failure_message: str | None = None
    worker_mode: str = "auto"
    last_heartbeat_at: str | None = None
    worker_2d_online: bool = False
    worker_2d_model: str | None = None
    worker_2d_gpu_name: str | None = None
    worker_3d_online: bool = False
    worker_3d_model: str | None = None
    worker_3d_gpu_name: str | None = None


class AIVideoSubmitRequest(BaseModel):
    aspect_ratio: Literal["9:16", "16:9", "1:1"] = "9:16"
    visual_style: Literal["comic_explainer", "2d_anime", "2d_cartoon", "3d_animation", "real_person"] = "3d_animation"
    target_shot_seconds: float = Field(default=4.0, ge=3.0, le=12.0)
    max_shots: int = Field(default=60, ge=1, le=60)
    episode_number: int | None = Field(default=None, ge=1)
    use_keyframe_i2v: bool = True
    preferred_provider: Literal["auto", "agnes", "zsky", "selfhost_gpu", "flux_motion"] = "auto"


class WorkerClaimedJob(BaseModel):
    story_id: uuid.UUID
    shot_number: int
    prompt: str
    negative_prompt: str = (
        "anime, manga, big shiny eyes, 3d render, cgi, photorealistic, realistic skin, glossy shading, "
        "cluttered background, cropped character, cut-off person, logos, signage, painted letters, "
        "worst quality, blurry, jittery, distorted, deformed, text, letters, "
        "subtitles, speech bubbles, watermark, logo"
    )
    width: int = 384
    height: int = 672
    duration_seconds: float = 4.0
    fps: int = 16
    keyframe_url: str | None = None
    model: str = "wan-1.3b-causvid"
    # Optional fields used by MiniMax H3 Turbo (ignored safely by older Wan2.1 notebooks)
    aspect_ratio: str = "9:16"
    visual_style: str = "comic_explainer"
    dialogue: str = ""
    language: str = "English"
    reference_image_urls: list[str] = Field(default_factory=list)
    ref_names: str = ""
    speaker: str = ""
    sound_hint: str = ""
    music_hint: str = ""
    voice_sample_url: str | None = None
    voice_start_sec: float = 0.0
    voice_duration_sec: float = 0.0
    story_title: str = ""


class WorkerStitchClip(BaseModel):
    url: str
    duration_sec: float = 4.5
    ext: str = "mp4"
    speaker: str = ""
    caption: str = ""


class WorkerStitchJob(BaseModel):
    story_id: uuid.UUID
    aspect_ratio: Literal["9:16", "16:9", "1:1"] = "16:9"
    width: int = 1280
    height: int = 720
    include_subtitles: bool = True
    clips: list[WorkerStitchClip] = Field(default_factory=list)
    audio_url: str | None = None
    audio_start_sec: float = 0.0
    ass_subtitles: str | None = None
    upload_url: str | None = None
    public_url: str | None = None
    force_external_audio: bool = False


class WorkerStitchCompleteUrlRequest(BaseModel):
    video_url: str = Field(min_length=8, max_length=2000)


class WorkerClaimResponse(BaseModel):
    job: WorkerClaimedJob | None = None
    stitch_job: WorkerStitchJob | None = None
    pending_count: int = 0


class WorkerFailRequest(BaseModel):
    error: str = Field(default="Worker reported failure.", max_length=1000)


class WorkerHeartbeatRequest(BaseModel):
    gpu_name: str | None = Field(default=None, max_length=160)
    model: str | None = Field(default=None, max_length=100)
    queue_size: int = Field(default=0, ge=0)
