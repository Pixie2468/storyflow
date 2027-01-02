"""Business logic for Voice-to-Board Autopilot (Sarvam STT, 2-pass JSON + Judge, resumable stages)."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Any, Literal

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.config import Settings, settings
from storyverse.core.auth import AuthenticatedUser, GuestLimitError
from storyverse.core.exceptions import (
    DomainValidationError,
    MediaConfigurationError,
    MediaGenerationError,
    NotFoundError,
)
from storyverse.integrations.audio import AudioProvider
from storyverse.integrations.image import ImageProvider
from storyverse.integrations.llm.base import LLMProvider
from storyverse.integrations.sfx import SFXProvider
from storyverse.integrations.storage import MediaStorage
from storyverse.integrations.video import VideoProvider
from storyverse.modules.autopilot.prompts import (
    build_slot_extraction_messages,
    build_slot_judge_messages,
    build_social_metadata_messages,
)
from storyverse.modules.autopilot.schemas import (
    ALL_STAGE_NAMES,
    AutopilotNextEpisodeResponse,
    AutopilotParseResponse,
    AutopilotStageName,
    AutopilotStartRequest,
    AutopilotStartResponse,
    AutopilotStepResponse,
    AutopilotTranscribeResponse,
    FieldSource,
    GeneratedSocialMetadata,
    JudgedSlotsOutput,
    RawSpokenSlots,
    ResolvedSlots,
)
from storyverse.modules.media import service as media_service
from storyverse.modules.media.schemas import (
    AIVideoSubmitRequest,
    EpisodeAudioGenerateRequest,
    StoryCharactersImagesGenerateRequest,
    ThumbnailGenerateRequest,
)
from storyverse.modules.scripts import service as scripts_service
from storyverse.modules.scripts.schemas import EpisodeScriptGenerateRequest
from storyverse.modules.stories import service as stories_service
from storyverse.modules.stories.models import Genre, MediaMode, Story, StoryFormat
from storyverse.modules.stories.schemas import (
    PRESET_DURATION_SECONDS,
    DurationPreset,
    StoryCreate,
    derive_story_title,
    normalize_duration_preset,
    normalize_genre,
)

logger = logging.getLogger(__name__)

_SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text"
_ALLOWED_GENRES = {g.value for g in Genre}

_JUDGEABLE_FIELDS: tuple[str, ...] = (
    "title",
    "genre",
    "format",
    "episode_count",
    "duration_preset",
    "target_duration_seconds",
    "language",
    "visual_style",
    "aspect_ratio",
    "voice_mode",
    "include_sfx",
    "include_follow_cta",
    "target_platforms",
)

_GUEST_MAX_AUTOPILOT_STORIES = 1


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


# ---------------------------------------------------------------------------
# Pure normalization & two-pass lock/merge logic (unit-test friendly)
# ---------------------------------------------------------------------------


def normalize_language_value(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None
    low = raw.strip().lower()
    if any(tok in low for tok in ("hindi", "hinglish", "hi-in", "hi", "हिन्दी", "हिंदी")):
        if low in {"hi", "hi-in"} or "hindi" in low or "hinglish" in low or "हिं" in low:
            return "Hindi"
    if any(tok in low for tok in ("gujarati", "guj", "gu-in", "gu", "ગુજરાતી")):
        if low in {"gu", "gu-in"} or "guj" in low or "ગુજરાતી" in low:
            return "Gujarati"
    if any(tok in low for tok in ("english", "en-in", "en-us", "en")):
        if low in {"en", "en-in", "en-us"} or "eng" in low:
            return "English"
    return None


def normalize_visual_style_value(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None
    key = raw.strip().lower().replace("-", "_").replace(" ", "_")
    if key in {"3d_animation", "3d", "pixar", "cgi", "3d_cartoon", "blender"}:
        return "3d_animation"
    if key in {"2d_cartoon", "2d", "cartoon", "2d_animation", "flat_2d", "vector"}:
        return "2d_cartoon"
    if key in {"2d_anime", "anime", "manga"}:
        return "2d_anime"
    if key in {"comic_explainer", "comic", "comic_strip", "explainer", "storybook_2d"}:
        return "comic_explainer"
    if key in {"real_person", "real", "live_action", "photoreal", "photorealistic", "cinematic"}:
        return "real_person"
    return None


def normalize_aspect_ratio_value(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None
    key = raw.strip().lower()
    if key in {"9:16", "vertical", "portrait", "reel", "reels", "short", "shorts"}:
        return "9:16"
    if key in {"16:9", "landscape", "horizontal", "wide", "widescreen", "youtube_wide"}:
        return "16:9"
    if key in {"1:1", "square"}:
        return "1:1"
    return None


def normalize_platforms_value(raw: list[str] | None) -> list[str] | None:
    if not raw:
        return None
    mapped: list[str] = []
    for item in raw:
        low = str(item or "").strip().lower()
        if any(tok in low for tok in ("insta", "ig", "reel")):
            if "instagram" not in mapped:
                mapped.append("instagram")
        elif any(tok in low for tok in ("youtube", "yt", "short")):
            if "youtube" not in mapped:
                mapped.append("youtube")
        elif any(tok in low for tok in ("facebook", "fb", "meta")):
            if "facebook" not in mapped:
                mapped.append("facebook")
    return mapped or None


def normalize_genre_value(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None
    norm = str(normalize_genre(raw))
    if norm in _ALLOWED_GENRES:
        return norm
    aliases = {
        "sciencefiction": "scifi",
        "tech": "informational",
        "news": "informational",
        "history": "historical",
        "mythology": "historical",
        "ghost": "horror",
        "spooky": "horror",
        "haunted": "horror",
        "funny": "comedy",
        "edu": "educational",
        "tutorial": "educational",
        "ad": "promotional",
        "marketing": "promotional",
        "promo": "promotional",
        "love": "romance",
        "detective": "mystery",
        "suspense": "thriller",
    }
    return aliases.get(norm)


def normalize_duration_values(
    raw_preset: str | None,
    raw_seconds: int | None,
) -> tuple[str | None, int | None]:
    preset_obj = normalize_duration_preset(raw_preset) if raw_preset else None
    preset_str: str | None = None
    seconds: int | None = None

    if isinstance(preset_obj, DurationPreset):
        preset_str = preset_obj.value
        if preset_obj != DurationPreset.CUSTOM and preset_obj in PRESET_DURATION_SECONDS:
            seconds = PRESET_DURATION_SECONDS[preset_obj]

    if raw_seconds is not None and raw_seconds > 0:
        seconds = max(15, min(660, int(raw_seconds)))
        if seconds <= 65:
            preset_str = DurationPreset.ZERO_TO_ONE.value
        elif seconds <= 130:
            preset_str = DurationPreset.ONE_TO_TWO.value
        elif seconds <= 190:
            preset_str = DurationPreset.TWO_TO_THREE.value
        else:
            preset_str = DurationPreset.CUSTOM.value

    return preset_str, seconds


def _detect_language_from_transcript(transcript: str) -> str:
    # Check Devanagari (Hindi) and Gujarati Unicode ranges first.
    if any("\u0a80" <= ch <= "\u0aff" for ch in transcript):
        return "Gujarati"
    if any("\u0900" <= ch <= "\u097f" for ch in transcript):
        return "Hindi"
    low = f" {transcript.lower()} "
    if any(tok in low for tok in (" hindi ", " hinglish ", " bhai ", " mein ", " chahiye ", " kahani ")):
        return "Hindi"
    if any(tok in low for tok in (" gujarati ", " guj ", " varta ", " maate ", " che ")):
        return "Gujarati"
    return "English"


def extract_user_locked_slots(raw: RawSpokenSlots) -> dict[str, Any]:
    """Return normalized dict containing ONLY explicitly spoken (non-null) user fields."""
    locked: dict[str, Any] = {}

    if raw.topic and raw.topic.strip():
        locked["topic"] = raw.topic.strip()[:2500]
    if raw.title and raw.title.strip():
        locked["title"] = raw.title.strip()[:200]

    genre = normalize_genre_value(raw.genre)
    if genre:
        locked["genre"] = genre

    if raw.format in {"single", "episodic"}:
        locked["format"] = raw.format

    if raw.episode_count is not None:
        locked["episode_count"] = max(1, min(5, int(raw.episode_count)))

    preset_str, sec = normalize_duration_values(
        raw.duration_preset, raw.target_duration_seconds
    )
    if preset_str:
        locked["duration_preset"] = preset_str
    if sec is not None:
        locked["target_duration_seconds"] = sec

    lang = normalize_language_value(raw.language)
    if lang:
        locked["language"] = lang

    style = normalize_visual_style_value(raw.visual_style)
    if style:
        locked["visual_style"] = style

    aspect = normalize_aspect_ratio_value(raw.aspect_ratio)
    if aspect:
        locked["aspect_ratio"] = aspect

    if raw.voice_mode in {"multi_voice", "narrator"}:
        locked["voice_mode"] = raw.voice_mode
    if raw.include_sfx is not None:
        locked["include_sfx"] = bool(raw.include_sfx)
    if raw.include_follow_cta is not None:
        locked["include_follow_cta"] = bool(raw.include_follow_cta)

    platforms = normalize_platforms_value(raw.target_platforms)
    if platforms:
        locked["target_platforms"] = platforms

    return locked


def merge_and_clamp_slots(
    *,
    transcript: str,
    raw_slots: RawSpokenSlots,
    judged: JudgedSlotsOutput,
) -> tuple[dict[str, Any], ResolvedSlots, dict[str, FieldSource]]:
    """Deterministically merge locked user slots + judge gap-fills + cross-field clamps."""
    user_locked = extract_user_locked_slots(raw_slots)
    topic = str(user_locked.get("topic") or transcript.strip()[:2500])
    reasons = {str(k): str(v).strip() for k, v in (judged.reasons or {}).items() if v}

    resolved_dict: dict[str, Any] = {"topic": topic}
    sources: dict[str, FieldSource] = {
        "topic": FieldSource(
            source="user" if "topic" in user_locked else "default",
            value=topic,
            reason="Taken directly from what you spoke." if "topic" in user_locked else "Used full transcript as topic.",
        )
    }

    def _pick(field: str, judged_val: Any, fallback: Any, default_reason: str) -> Any:
        if field in user_locked and user_locked[field] is not None:
            val = user_locked[field]
            resolved_dict[field] = val
            sources[field] = FieldSource(
                source="user",
                value=val,
                reason="Explicitly requested in your prompt.",
            )
            return val
        if judged_val is not None:
            resolved_dict[field] = judged_val
            sources[field] = FieldSource(
                source="judge",
                value=judged_val,
                reason=reasons.get(field) or default_reason,
            )
            return judged_val
        resolved_dict[field] = fallback
        sources[field] = FieldSource(
            source="default",
            value=fallback,
            reason=default_reason,
        )
        return fallback

    # 1. Core creative choices
    genre_val = _pick(
        "genre",
        normalize_genre_value(judged.genre),
        "drama",
        "Picked a balanced storytelling genre for your topic.",
    )
    fmt_val = _pick(
        "format",
        judged.format if judged.format in {"single", "episodic"} else None,
        "single",
        "Decided single vs episodic based on the topic's arc.",
    )
    # Cross-field rule: explicit episode_count >= 2 implies episodic if format wasn't locked by user.
    if (
        "format" not in user_locked
        and "episode_count" in user_locked
        and int(user_locked["episode_count"]) >= 2
    ):
        fmt_val = "episodic"
        resolved_dict["format"] = "episodic"
        sources["format"] = FieldSource(
            source="user",
            value="episodic",
            reason="Inferred episodic because you asked for multiple episodes.",
        )

    # Episode count invariant strictly enforced!
    if fmt_val == "single":
        ep_count = 1
        ep_source: FieldSource = (
            sources["episode_count"]
            if "episode_count" in user_locked and user_locked["episode_count"] == 1
            else FieldSource(
                source="judge" if "format" not in user_locked else "default",
                value=1,
                reason="Single standalone video uses 1 episode.",
            )
        )
        resolved_dict["episode_count"] = ep_count
        sources["episode_count"] = ep_source
    else:
        raw_ep = (
            user_locked.get("episode_count")
            if "episode_count" in user_locked
            else judged.episode_count
        )
        clamped_ep = max(2, min(5, int(raw_ep) if raw_ep is not None else 3))
        resolved_dict["episode_count"] = clamped_ep
        if "episode_count" in user_locked:
            sources["episode_count"] = FieldSource(
                source="user",
                value=clamped_ep,
                reason="Explicitly requested in your prompt.",
            )
        else:
            sources["episode_count"] = FieldSource(
                source="judge" if judged.episode_count is not None else "default",
                value=clamped_ep,
                reason=reasons.get("episode_count")
                or "Defaulted to a tight 3-episode arc (Ep 1 generated first).",
            )

    # 2. Platforms (needed to bias aspect ratio + duration defaults)
    platforms_val = _pick(
        "target_platforms",
        normalize_platforms_value(judged.target_platforms),
        ["instagram", "youtube"],
        "Defaulted to Instagram Reels and YouTube Shorts.",
    )

    # 3. Aspect ratio
    low_transcript = transcript.lower()
    wants_vertical = bool(
        {"instagram", "youtube"}.intersection(platforms_val)
        or any(tok in low_transcript for tok in ("reel", "short", "vertical", "insta"))
    )
    default_aspect = "9:16" if wants_vertical else "16:9"
    _pick(
        "aspect_ratio",
        normalize_aspect_ratio_value(judged.aspect_ratio),
        default_aspect,
        "Matched vertical 9:16 for Reels/Shorts." if default_aspect == "9:16" else "Used widescreen 16:9.",
    )

    # 4. Duration preset & seconds
    j_preset, j_seconds = normalize_duration_values(
        judged.duration_preset, judged.target_duration_seconds
    )
    if "target_duration_seconds" in user_locked or "duration_preset" in user_locked:
        u_preset, u_seconds = normalize_duration_values(
            user_locked.get("duration_preset"),
            user_locked.get("target_duration_seconds"),
        )
        final_preset = u_preset or DurationPreset.ZERO_TO_ONE.value
        final_seconds = u_seconds or 60
        resolved_dict["duration_preset"] = final_preset
        resolved_dict["target_duration_seconds"] = final_seconds
        sources["duration_preset"] = FieldSource(
            source="user",
            value=final_preset,
            reason="Explicitly requested in your prompt.",
        )
        sources["target_duration_seconds"] = FieldSource(
            source="user",
            value=final_seconds,
            reason="Explicitly requested in your prompt.",
        )
    else:
        default_preset = DurationPreset.ZERO_TO_ONE.value
        default_seconds = 60
        resolved_dict["duration_preset"] = j_preset or default_preset
        resolved_dict["target_duration_seconds"] = j_seconds or default_seconds
        src_kind = "judge" if (j_preset or j_seconds) else "default"
        dur_reason = reasons.get("duration_preset") or reasons.get("target_duration_seconds") or "Short ~60s runtime works best for Reels/Shorts."
        sources["duration_preset"] = FieldSource(source=src_kind, value=resolved_dict["duration_preset"], reason=dur_reason)
        sources["target_duration_seconds"] = FieldSource(source=src_kind, value=resolved_dict["target_duration_seconds"], reason=dur_reason)

    # 5. Language
    _pick(
        "language",
        normalize_language_value(judged.language),
        _detect_language_from_transcript(transcript),
        "Matched the language of your spoken request.",
    )

    # 6. Visual style
    _pick(
        "visual_style",
        normalize_visual_style_value(judged.visual_style),
        "3d_animation",
        "Defaulted to stylized 3D animation for strong short-form retention.",
    )

    # 7. Voice mode, SFX, Follow CTA
    default_voice_mode = (
        "narrator"
        if genre_val in {"informational", "educational", "promotional"}
        else "multi_voice"
    )
    _pick(
        "voice_mode",
        judged.voice_mode if judged.voice_mode in {"multi_voice", "narrator"} else None,
        default_voice_mode,
        "Used expressive multi-voice cast for story dialogue."
        if default_voice_mode == "multi_voice"
        else "Used clean single narrator for explainer style.",
    )
    _pick(
        "include_sfx",
        judged.include_sfx,
        True,
        "Enabled sound effects for stronger reel immersion.",
    )
    _pick(
        "include_follow_cta",
        judged.include_follow_cta,
        bool(fmt_val == "episodic"),
        "Added a follow-for-next-part CTA since this is an episodic series."
        if fmt_val == "episodic"
        else "Skipped follow CTA for a standalone story.",
    )

    # 8. Title
    derived_title = derive_story_title(
        explicit_title=None,
        user_prompt=topic,
        enhanced_prompt=None,
        seed_keyword=None,
        genre=Genre(genre_val),
    )
    _pick(
        "title",
        judged.title.strip()[:200] if judged.title and judged.title.strip() else None,
        derived_title,
        "Generated a concise, punchy title from your topic.",
    )

    resolved = ResolvedSlots(**resolved_dict)
    return user_locked, resolved, sources


# ---------------------------------------------------------------------------
# Stage graph helpers
# ---------------------------------------------------------------------------


def build_initial_autopilot_plan(
    *,
    transcript: str,
    user_slots: dict[str, Any],
    resolved: ResolvedSlots,
    field_sources: dict[str, FieldSource],
    auto_schedule: bool = False,
) -> dict[str, Any]:
    now = _now_iso()
    stages = {
        name: {"status": "pending", "error": None, "updated_at": now}
        for name in ALL_STAGE_NAMES
    }
    return {
        "enabled": True,
        "status": "running",
        "raw_transcript": transcript.strip(),
        "user_slots": user_slots,
        "resolved_slots": resolved.model_dump(mode="json"),
        "field_sources": {k: v.model_dump(mode="json") for k, v in field_sources.items()},
        "social_metadata": None,
        "target_platforms": list(resolved.target_platforms),
        "active_episode": 1,
        "total_episodes": resolved.episode_count,
        "completed_episodes": [],
        "auto_publish": False,
        "auto_schedule": bool(auto_schedule),
        "stages": stages,
        "last_error": None,
        "updated_at": now,
    }


def pick_next_eligible_stages(plan: dict[str, Any]) -> list[AutopilotStageName]:
    """Return all currently runnable stages respecting DAG dependencies."""
    if not plan or plan.get("status") not in {"running"}:
        return []

    stages = plan.get("stages") or {}

    def _status(name: str) -> str:
        entry = stages.get(name) or {}
        return str(entry.get("status") or "pending")

    def _done(name: str) -> bool:
        return _status(name) in {"completed", "skipped"}

    def _soft_done(name: str) -> bool:
        # Soft-failing stages (metadata/thumbnail/characters) must not deadlock video gen.
        return _status(name) in {"completed", "skipped", "failed"}

    eligible: list[AutopilotStageName] = []

    if _status("enhance_prompt") == "pending":
        return ["enhance_prompt"]
    if not _done("enhance_prompt"):
        return []

    if _status("outline") == "pending":
        return ["outline"]
    if not _done("outline"):
        return []

    # After outline completes: fan out metadata + thumbnail + characters + script!
    if _status("metadata") == "pending":
        eligible.append("metadata")
    if _status("scripts") == "pending":
        eligible.append("scripts")
    if _status("characters") == "pending":
        eligible.append("characters")
    # Wait for BOTH metadata (tailored prompt) and characters (vault portrait refs)
    # so the thumbnail matches the exact characters in the vault and video clips!
    if _status("thumbnail") == "pending" and _soft_done("metadata") and _soft_done("characters"):
        eligible.append("thumbnail")

    # Audio requires scripts completed for the active episode.
    if _status("audio") == "pending" and _done("scripts"):
        eligible.append("audio")

    # Video submission requires audio completed AND characters settled (for portrait I2V refs).
    if (
        _status("submit_video") == "pending"
        and _done("audio")
        and _soft_done("characters")
    ):
        eligible.append("submit_video")

    return eligible


# ---------------------------------------------------------------------------
# Sarvam AI Speech-to-Text
# ---------------------------------------------------------------------------


async def transcribe_audio_with_sarvam(
    *,
    audio_bytes: bytes,
    filename: str,
    content_type: str,
    language_code: str = "unknown",
    app_settings: Settings = settings,
) -> AutopilotTranscribeResponse:
    """Transcribe spoken Hindi, English, Hinglish, or Gujarati via Sarvam Saaras STT."""
    api_key = app_settings.sarvam_api_key.strip()
    if not api_key:
        raise MediaConfigurationError(
            "Sarvam STT is not configured. Set SARVAM_API_KEY in backend/.env."
        )
    if not audio_bytes:
        raise DomainValidationError("Uploaded audio recording is empty.")
    if len(audio_bytes) > 12 * 1024 * 1024:
        raise DomainValidationError("Audio recording exceeds 12 MB limit.")

    allowed_codes = {"unknown", "hi-IN", "en-IN", "gu-IN"}
    resolved_lang = language_code.strip() if language_code else "unknown"
    if resolved_lang not in allowed_codes:
        resolved_lang = "unknown"

    model_name = app_settings.sarvam_stt_model.strip() or "saaras:v4"
    headers = {"api-subscription-key": api_key}
    form_data = {
        "model": model_name,
        "language_code": resolved_lang,
        "mode": "transcribe",
    }

    # Strip codec parameters like `;codecs=opus` because Sarvam rejects `audio/webm;codecs=opus` with 400.
    raw_ct = (content_type or "audio/webm").split(";", 1)[0].strip().lower() or "audio/webm"
    mime_ext_map = {
        "audio/webm": "webm",
        "video/webm": "webm",
        "audio/ogg": "ogg",
        "audio/opus": "opus",
        "audio/mp4": "mp4",
        "audio/x-m4a": "m4a",
        "audio/m4a": "m4a",
        "audio/aac": "aac",
        "audio/wav": "wav",
        "audio/x-wav": "wav",
        "audio/wave": "wav",
        "audio/mpeg": "mp3",
        "audio/mp3": "mp3",
        "audio/flac": "flac",
    }
    ext = mime_ext_map.get(raw_ct, "webm")
    clean_filename = filename.strip() if filename and "." in filename else f"voice-prompt.{ext}"
    if clean_filename.endswith(".webm") and ext != "webm":
        clean_filename = f"voice-prompt.{ext}"

    mime_attempts = [raw_ct]
    if "application/octet-stream" not in mime_attempts:
        mime_attempts.append("application/octet-stream")

    response: httpx.Response | None = None
    async with httpx.AsyncClient(timeout=45.0) as client:
        for attempt_idx, attempt_mime in enumerate(mime_attempts):
            files = {
                "file": (
                    clean_filename,
                    audio_bytes,
                    attempt_mime,
                )
            }
            try:
                response = await client.post(
                    _SARVAM_STT_URL,
                    headers=headers,
                    data=form_data,
                    files=files,
                )
            except httpx.HTTPError as exc:
                raise MediaGenerationError(f"Failed to reach Sarvam STT: {exc}") from exc

            if (
                response.status_code == 400
                and attempt_idx + 1 < len(mime_attempts)
                and "invalid file type" in response.text.lower()
            ):
                logger.info(
                    "Sarvam STT rejected MIME '%s'; retrying with '%s'.",
                    attempt_mime,
                    mime_attempts[attempt_idx + 1],
                )
                continue
            break

    assert response is not None
    if response.status_code >= 400:
        detail = response.text[:300]
        logger.warning("Sarvam STT failed (%s): %s", response.status_code, detail)
        raise MediaGenerationError(
            f"Sarvam speech-to-text error ({response.status_code}): {detail}"
        )

    body = response.json()
    transcript = str(body.get("transcript") or "").strip()
    if not transcript:
        raise MediaGenerationError(
            "Could not hear any speech in that recording. Try speaking closer to the mic or type your idea."
        )

    return AutopilotTranscribeResponse(
        transcript=transcript,
        language_code=body.get("language_code") or resolved_lang,
        provider="sarvam",
        model=model_name,
    )


# ---------------------------------------------------------------------------
# Guest quota & Two-Pass Parse / Start
# ---------------------------------------------------------------------------


async def assert_guest_autopilot_quota(
    db: AsyncSession,
    user: AuthenticatedUser,
) -> None:
    """Allow anonymous guests 1 full autopilot story run (bypassing inner 12-job cap)."""
    if not user.is_anonymous:
        return
    stmt = select(func.count(Story.id)).where(
        Story.owner_id == user.sub,
        Story.autopilot_plan.is_not(None),
    )
    count = int((await db.execute(stmt)).scalar_one())
    if count >= _GUEST_MAX_AUTOPILOT_STORIES:
        raise GuestLimitError(
            "Guest preview allows 1 full Voice Autopilot story. "
            "Sign in with Google to create unlimited automated reels."
        )


async def parse_voice_prompt(
    llm: LLMProvider,
    *,
    transcript: str,
    overrides: RawSpokenSlots | None = None,
) -> AutopilotParseResponse:
    """Run Pass 1 (strict extract) -> lock user fields -> Pass 2 (LLM Judge) -> clamp."""
    cleaned = transcript.strip()
    if len(cleaned) < 3:
        raise DomainValidationError("Provide a spoken or typed idea with at least 3 characters.")

    raw_slots = await llm.generate_structured(
        build_slot_extraction_messages(cleaned),
        response_model=RawSpokenSlots,
        temperature=0.1,
    )

    if overrides is not None:
        merged_raw = raw_slots.model_dump()
        for k, v in overrides.model_dump(exclude_none=True).items():
            merged_raw[k] = v
        raw_slots = RawSpokenSlots(**merged_raw)

    locked_so_far = extract_user_locked_slots(raw_slots)
    topic = str(locked_so_far.get("topic") or cleaned[:2500])
    missing_fields = [f for f in _JUDGEABLE_FIELDS if f not in locked_so_far]

    if missing_fields:
        judged = await llm.generate_structured(
            build_slot_judge_messages(
                transcript=cleaned,
                topic=topic,
                user_slots=locked_so_far,
                missing_fields=missing_fields,
            ),
            response_model=JudgedSlotsOutput,
            temperature=0.35,
        )
    else:
        judged = JudgedSlotsOutput()

    user_locked, resolved, sources = merge_and_clamp_slots(
        transcript=cleaned,
        raw_slots=raw_slots,
        judged=judged,
    )
    return AutopilotParseResponse(
        transcript=cleaned,
        user_slots=user_locked,
        resolved_slots=resolved,
        field_sources=sources,
    )


async def start_autopilot(
    db: AsyncSession,
    *,
    llm: LLMProvider,
    user: AuthenticatedUser,
    payload: AutopilotStartRequest,
) -> AutopilotStartResponse:
    """Parse transcript, fill missing slots via Judge, create Story, and initialize plan."""
    await assert_guest_autopilot_quota(db, user)

    parsed = await parse_voice_prompt(
        llm,
        transcript=payload.transcript,
        overrides=payload.overrides,
    )
    resolved = parsed.resolved_slots
    preset_enum = normalize_duration_preset(resolved.duration_preset)

    story_create = StoryCreate(
        title=resolved.title,
        user_prompt=resolved.topic,
        genre=Genre(resolved.genre),
        format=StoryFormat(resolved.format),
        media_mode=MediaMode.VIDEO,
        episode_count=resolved.episode_count,
        duration_preset=preset_enum if isinstance(preset_enum, DurationPreset) else DurationPreset.CUSTOM,
        target_duration_seconds=resolved.target_duration_seconds,
        language=resolved.language,
    )
    story = await stories_service.create_story(
        db,
        story_create,
        owner_id=user.sub,
        owner_email=user.email,
        is_anonymous=user.is_anonymous,
    )
    plan = build_initial_autopilot_plan(
        transcript=parsed.transcript,
        user_slots=parsed.user_slots,
        resolved=resolved,
        field_sources=parsed.field_sources,
        auto_schedule=payload.auto_schedule,
    )
    story.autopilot_plan = plan
    await db.commit()
    await db.refresh(story)

    return AutopilotStartResponse(
        story_id=story.id,
        autopilot_plan=plan,
        resolved_slots=resolved,
        field_sources=parsed.field_sources,
    )


# ---------------------------------------------------------------------------
# Atomic JSONB stage updates (safe for parallel step requests)
# ---------------------------------------------------------------------------


async def _load_story_for_update(
    db: AsyncSession,
    story_id: uuid.UUID,
    *,
    owner_id: str,
) -> Story:
    stmt = (
        select(Story)
        .where(Story.id == story_id, Story.owner_id == owner_id)
        .with_for_update()
    )
    story = (await db.execute(stmt)).scalar_one_or_none()
    if story is None:
        raise NotFoundError(f"Story '{story_id}' not found.")
    return story


async def _update_stage_state(
    db: AsyncSession,
    *,
    story_id: uuid.UUID,
    owner_id: str,
    stage: AutopilotStageName,
    status: str,
    error: str | None = None,
    social_metadata: dict[str, Any] | None = None,
    plan_status: str | None = None,
) -> dict[str, Any]:
    story = await _load_story_for_update(db, story_id, owner_id=owner_id)
    plan = dict(story.autopilot_plan or {})
    stages = dict(plan.get("stages") or {})
    now = _now_iso()

    stages[stage] = {
        "status": status,
        "error": error[:600] if error else None,
        "updated_at": now,
    }
    plan["stages"] = stages
    plan["updated_at"] = now
    if social_metadata is not None:
        plan["social_metadata"] = social_metadata
    if error and stage in {"enhance_prompt", "outline", "scripts", "audio", "submit_video"}:
        plan["last_error"] = f"{stage}: {error[:400]}"
    elif status in {"completed", "skipped"} and not any(
        (v or {}).get("status") == "failed"
        for k, v in stages.items()
        if k in {"enhance_prompt", "outline", "scripts", "audio", "submit_video"}
    ):
        plan["last_error"] = None

    if plan_status is not None:
        plan["status"] = plan_status

    story.autopilot_plan = plan
    await db.commit()
    return plan


# ---------------------------------------------------------------------------
# Resumable stage execution (1 bounded step per HTTP call — safe for Vercel 60s)
# ---------------------------------------------------------------------------


async def run_autopilot_step(
    db: AsyncSession,
    *,
    story_id: uuid.UUID,
    owner_id: str,
    owner_email: str | None,
    llm: LLMProvider,
    image_provider: ImageProvider,
    audio_provider: AudioProvider,
    sfx_provider: SFXProvider,
    video_provider: VideoProvider,
    storage: MediaStorage,
    requested_stage: AutopilotStageName | None = None,
    episode_number: int | None = None,
) -> AutopilotStepResponse:
    """Execute one bounded autopilot stage and persist state atomically."""
    story = await _load_story_for_update(db, story_id, owner_id=owner_id)
    plan = dict(story.autopilot_plan or {})
    if not plan or not plan.get("enabled"):
        raise DomainValidationError("Autopilot is not enabled for this story.")

    eligible = pick_next_eligible_stages(plan)
    if requested_stage:
        if requested_stage not in eligible:
            # Allow re-running a failed or still-pending stage if already satisfied.
            current_entry = (plan.get("stages") or {}).get(requested_stage) or {}
            if current_entry.get("status") in {"completed", "skipped"}:
                await db.commit()
                return AutopilotStepResponse(
                    story_id=story.id,
                    executed_stage=requested_stage,
                    stage_status=current_entry.get("status"),
                    autopilot_plan=plan,
                    next_stages=eligible,
                    message=f"Stage '{requested_stage}' already finished.",
                )
            await db.commit()
            return AutopilotStepResponse(
                story_id=story.id,
                executed_stage=None,
                stage_status=None,
                autopilot_plan=plan,
                next_stages=eligible,
                message=f"Stage '{requested_stage}' is waiting on dependencies.",
            )
        stage: AutopilotStageName = requested_stage
    else:
        if not eligible:
            await db.commit()
            return AutopilotStepResponse(
                story_id=story.id,
                executed_stage=None,
                stage_status=None,
                autopilot_plan=plan,
                next_stages=[],
                message="No pending autopilot stages ready.",
            )
        stage = eligible[0]

    resolved = dict(plan.get("resolved_slots") or {})
    active_ep = int(episode_number or plan.get("active_episode") or 1)
    visual_style = str(resolved.get("visual_style") or "3d_animation")
    aspect_ratio = str(resolved.get("aspect_ratio") or "9:16")
    voice_mode = str(resolved.get("voice_mode") or "multi_voice")
    include_sfx = bool(resolved.get("include_sfx", True))
    include_cta = bool(resolved.get("include_follow_cta", False))
    platforms = list(plan.get("target_platforms") or resolved.get("target_platforms") or [])
    social_meta_saved = plan.get("social_metadata") if isinstance(plan.get("social_metadata"), dict) else None

    # Mark running and release row lock BEFORE slow external API calls.
    stages = dict(plan.get("stages") or {})
    stages[stage] = {"status": "running", "error": None, "updated_at": _now_iso()}
    plan["stages"] = stages
    plan["updated_at"] = _now_iso()
    story.autopilot_plan = plan
    await db.commit()

    soft_failure_stages = {"metadata", "thumbnail", "characters"}
    message = ""
    stage_status = "completed"
    err_text: str | None = None
    new_social_meta: dict[str, Any] | None = None
    next_plan_status: str | None = None

    try:
        if stage == "enhance_prompt":
            res = await stories_service.enhance_story_prompt(
                db,
                llm,
                story.id,
                owner_id=owner_id,
                owner_email=owner_email,
            )
            # Only adopt LLM's title suggestion if user didn't explicitly supply a title.
            user_slots = dict(plan.get("user_slots") or {})
            if "title" not in user_slots and res.title_suggestion:
                refreshed = await stories_service.get_story(db, story.id, owner_id=owner_id)
                refreshed.title = res.title_suggestion.strip()[:200]
                await db.flush()
            await db.commit()
            message = "Prompt enhanced."

        elif stage == "outline":
            await scripts_service.generate_outline(db, llm, story.id)
            await scripts_service.approve_outline(db, story.id, approved=True)
            await db.commit()
            message = "Story outline generated and approved."

        elif stage == "scripts":
            cta_hint = (
                " Include a short, natural follow-for-next-part CTA at the very end."
                if include_cta and int(plan.get("total_episodes") or 1) > active_ep
                else ""
            )
            await scripts_service.generate_episode_draft(
                db,
                llm,
                story.id,
                active_ep,
                EpisodeScriptGenerateRequest(
                    instructions=(
                        f"Keep pacing tight for a {resolved.get('target_duration_seconds', 60)}s "
                        f"{aspect_ratio} reel/video.{cta_hint}"
                    ),
                    include_follow_cta_suggestion=include_cta,
                ),
            )
            await scripts_service.approve_episode_script(db, story.id, active_ep, approved=True)
            await db.commit()
            message = f"Episode {active_ep} script drafted and approved."

        elif stage == "metadata":
            fresh_story = await stories_service.get_story(db, story.id, owner_id=owner_id)
            ep_title = None
            ep_summary = None
            for ep_plan in fresh_story.episode_plans or []:
                if isinstance(ep_plan, dict) and int(ep_plan.get("episode_number") or 0) == active_ep:
                    ep_title = str(ep_plan.get("title") or "") or None
                    ep_summary = str(ep_plan.get("summary") or "") or None
                    break
            generated = await llm.generate_structured(
                build_social_metadata_messages(
                    story=fresh_story,
                    platforms=platforms,
                    episode_number=active_ep,
                    episode_title=ep_title,
                    episode_summary=ep_summary,
                    visual_style=visual_style,
                ),
                response_model=GeneratedSocialMetadata,
                temperature=0.65,
            )
            new_social_meta = generated.model_dump(mode="json")
            message = "Social title, description, tags, and thumbnail prompt ready."

        elif stage == "thumbnail":
            custom_thumb_prompt = (
                str(social_meta_saved.get("thumbnail_prompt") or "").strip() or None
                if social_meta_saved
                else None
            )
            await media_service.generate_story_thumbnail(
                db,
                image_provider=image_provider,
                storage=storage,
                story_id=story.id,
                payload=ThumbnailGenerateRequest(
                    prompt=custom_thumb_prompt,
                    style=visual_style,
                    episode_number=active_ep,
                ),
                owner_id=owner_id,
                owner_email=owner_email,
            )
            await media_service.approve_story_thumbnail(
                db,
                story_id=story.id,
                owner_id=owner_id,
            )
            await db.commit()
            message = f"Episode {active_ep} cover generated and approved."

        elif stage == "characters":
            try:
                await media_service.generate_all_story_character_images(
                    db,
                    image_provider=image_provider,
                    storage=storage,
                    story_id=story.id,
                    payload=StoryCharactersImagesGenerateRequest(
                        style=visual_style,
                        sync_from_outline=True,
                        overwrite=False,
                    ),
                    owner_id=owner_id,
                    owner_email=owner_email,
                )
                await db.commit()
                message = "Character portraits synced and generated."
            except DomainValidationError as exc:
                # Faceless/informational stories may have zero character arcs — skip cleanly!
                if "no characters found" in str(exc).lower():
                    stage_status = "skipped"
                    message = "No named characters in outline — skipped portrait generation."
                else:
                    raise

        elif stage == "audio":
            audio_res = await media_service.generate_episode_audio(
                db,
                audio_provider=audio_provider,
                storage=storage,
                sfx_provider=sfx_provider,
                llm=llm,
                story_id=story.id,
                episode_number=active_ep,
                payload=EpisodeAudioGenerateRequest(
                    voice=None,
                    mode="multi_voice" if voice_mode == "multi_voice" else "narrator",
                    include_sfx=include_sfx,
                    dialogue_only=True,
                ),
                owner_id=owner_id,
                owner_email=owner_email,
            )
            # Sync active episode's audio + exact timeline onto Story so submit_ai_video_shots
            # and render_story_video_mp4 use exact frame-locked lip/subtitle timing!
            ep_row = await scripts_service.get_episode(db, story.id, active_ep)
            fresh_story = await stories_service.get_story(db, story.id, owner_id=owner_id)
            fresh_story.audio_url = audio_res.audio_url
            fresh_story.audio_duration_seconds = audio_res.duration_seconds
            fresh_story.audio_voice = audio_res.voice
            fresh_story.audio_timeline = ep_row.audio_timeline
            await db.commit()
            message = f"Episode {active_ep} audio generated ({audio_res.duration_seconds:.1f}s)."

        elif stage == "submit_video":
            safe_aspect: Literal["9:16", "16:9", "1:1"] = (
                aspect_ratio
                if aspect_ratio in {"9:16", "16:9", "1:1"}
                else "9:16"
            )
            safe_style: Literal[
                "comic_explainer",
                "2d_anime",
                "2d_cartoon",
                "3d_animation",
                "real_person",
            ] = (
                visual_style
                if visual_style
                in {
                    "comic_explainer",
                    "2d_anime",
                    "2d_cartoon",
                    "3d_animation",
                    "real_person",
                }
                else "3d_animation"
            )
            video_res = await media_service.submit_ai_video_shots(
                db,
                video_provider=video_provider,
                image_provider=image_provider,
                storage=storage,
                llm=llm,
                story_id=story.id,
                payload=AIVideoSubmitRequest(
                    aspect_ratio=safe_aspect,
                    visual_style=safe_style,
                    target_shot_seconds=4.0,
                    max_shots=60,
                    episode_number=active_ep,
                    use_keyframe_i2v=True,
                    preferred_provider="auto",
                ),
                owner_id=owner_id,
                owner_email=owner_email,
            )
            await db.commit()
            all_done = bool(
                video_res.shots
                and all(s.status == "completed" for s in video_res.shots)
            )
            next_plan_status = "ready_for_review" if all_done else "generating_clips"
            message = (
                f"Episode {active_ep} ready for review ({len(video_res.shots)} shots)."
                if all_done
                else f"Queued {len(video_res.shots)} video clips for Episode {active_ep}."
            )

    except Exception as exc:
        logger.exception("Autopilot stage '%s' failed for story %s", stage, story_id)
        await db.rollback()
        err_text = str(exc)
        stage_status = "failed"
        message = f"Stage '{stage}' failed: {err_text[:240]}"
        if stage not in soft_failure_stages:
            next_plan_status = "failed"

    updated_plan = await _update_stage_state(
        db,
        story_id=story_id,
        owner_id=owner_id,
        stage=stage,
        status=stage_status,
        error=err_text,
        social_metadata=new_social_meta,
        plan_status=next_plan_status,
    )
    return AutopilotStepResponse(
        story_id=story_id,
        executed_stage=stage,
        stage_status=stage_status,  # type: ignore[arg-type]
        autopilot_plan=updated_plan,
        next_stages=pick_next_eligible_stages(updated_plan),
        message=message,
        error=err_text,
    )


async def retry_autopilot_stage(
    db: AsyncSession,
    *,
    story_id: uuid.UUID,
    owner_id: str,
    stage: AutopilotStageName,
) -> dict[str, Any]:
    story = await _load_story_for_update(db, story_id, owner_id=owner_id)
    plan = dict(story.autopilot_plan or {})
    if not plan or not plan.get("enabled"):
        raise DomainValidationError("Autopilot is not enabled for this story.")

    stages = dict(plan.get("stages") or {})
    stages[stage] = {"status": "pending", "error": None, "updated_at": _now_iso()}
    plan["stages"] = stages
    plan["status"] = "running"
    plan["last_error"] = None
    plan["updated_at"] = _now_iso()
    story.autopilot_plan = plan
    await db.commit()
    return plan


async def advance_to_next_episode(
    db: AsyncSession,
    *,
    story_id: uuid.UUID,
    owner_id: str,
) -> AutopilotNextEpisodeResponse:
    """Approve current episode and queue Episode N+1 (script -> audio -> video clips)."""
    story = await _load_story_for_update(db, story_id, owner_id=owner_id)
    plan = dict(story.autopilot_plan or {})
    if not plan or not plan.get("enabled"):
        raise DomainValidationError("Autopilot is not enabled for this story.")

    total_eps = int(plan.get("total_episodes") or story.episode_count or 1)
    current_ep = int(plan.get("active_episode") or 1)
    if current_ep >= total_eps:
        raise DomainValidationError(
            f"Episode {current_ep} is already the final episode ({total_eps} total)."
        )

    from storyverse.modules.media.episode_sync import snapshot_story_to_episode

    # Preserve ALL of Episode N's finished media (cover, voice, video, shots) on its Episode row
    # before preparing Episode N+1 so the creator can always jump back to edit/re-render Episode N!
    await snapshot_story_to_episode(db, story, episode_number=current_ep)

    completed_eps = list(plan.get("completed_episodes") or [])
    if current_ep not in completed_eps:
        completed_eps.append(current_ep)

    next_ep = current_ep + 1
    now = _now_iso()
    stages = dict(plan.get("stages") or {})
    # Re-run ALL per-episode stages including thumbnail & metadata; keep outline + cast locked!
    for reset_stage in ("scripts", "metadata", "thumbnail", "audio", "submit_video"):
        stages[reset_stage] = {"status": "pending", "error": None, "updated_at": now}

    # Clear active Story media slots so Episode N+1 starts cleanly (Episode N is safe on its row).
    story.thumbnail_url = None
    story.thumbnail_prompt = None
    story.audio_url = None
    story.audio_duration_seconds = None
    story.audio_timeline = None
    story.video_url = None
    story.video_reel_plan = None

    plan["completed_episodes"] = completed_eps
    plan["active_episode"] = next_ep
    plan["max_episode_started"] = max(int(plan.get("max_episode_started") or 1), next_ep)
    plan["social_metadata"] = None
    plan["stages"] = stages
    plan["status"] = "running"
    plan["last_error"] = None
    plan["updated_at"] = now
    story.autopilot_plan = plan
    await db.commit()

    return AutopilotNextEpisodeResponse(
        story_id=story.id,
        active_episode=next_ep,
        total_episodes=total_eps,
        autopilot_plan=plan,
        next_stages=pick_next_eligible_stages(plan),
    )
