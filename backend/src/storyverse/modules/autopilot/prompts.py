"""LLM prompts for two-pass slot extraction, judging, and social metadata."""

from __future__ import annotations

import json
from typing import Any

from storyverse.integrations.llm.base import LLMMessage
from storyverse.modules.stories.models import Story

_VALID_GENRES = (
    "fantasy, scifi, informational, educational, promotional, action, adventure, "
    "romance, comedy, romcom, horror, mystery, thriller, drama, historical"
)
_VALID_DURATIONS = "0-1 min (60s), 1-2 min (120s), 2-3 min (180s)"
_VALID_STYLES = "3d_animation, 2d_cartoon, 2d_anime, comic_explainer, real_person"
_VALID_ASPECTS = "9:16, 16:9, 1:1"
_VALID_LANGUAGES = "English, Hindi, Gujarati"
_VALID_PLATFORMS = "youtube, instagram, facebook"


def build_slot_extraction_messages(transcript: str) -> list[LLMMessage]:
    """Pass 1: strictly extract ONLY explicitly stated parameters; leave everything else null."""
    system_prompt = f"""You are a strict slot extractor for StoryFlow, an AI reel and story video generator.
Your input is a raw spoken transcript from a user who may speak English, Hindi, Hinglish (Hindi in Roman script), or Gujarati (in Gujarati or Roman script).

CRITICAL RULES:
1. Extract ONLY details the user EXPLICITLY said or unmistakably requested.
2. Set every field the user did NOT mention to null. DO NOT guess or infer defaults!
   - Example: If the user says "make a reel about haunted trains", set `topic` to "haunted trains", and set `genre`, `format`, `episode_count`, `duration_preset`, `language`, `visual_style`, `aspect_ratio`, `target_platforms` to null (WAIT: if they explicitly say "reel" or "short", keep `aspect_ratio` as null unless they say vertical/9:16 OR mention a platform — platform extraction goes into `target_platforms`).
   - Example: If the user says "I want a 3d episodic story in hindi for insta and youtube about haunted local trains":
     - `topic`: "haunted local trains"
     - `format`: "episodic"
     - `visual_style`: "3d_animation"
     - `language`: "Hindi"
     - `target_platforms`: ["instagram", "youtube"]
     - `genre`: null (user did not name a genre)
     - `episode_count`: null (user did not give a number)
     - `duration_preset`: null
     - `aspect_ratio`: null
3. Allowed canonical values (when explicitly stated):
   - `genre`: one of [{_VALID_GENRES}]
   - `format`: "single" or "episodic"
   - `episode_count`: integer 1..5 (only if explicitly stated; e.g. "3 parts" -> 3)
   - `duration_preset`: one of ["0-1 min", "1-2 min", "2-3 min", "custom"] (only if stated)
   - `target_duration_seconds`: integer seconds (only if user gave a time like "30 seconds" or "2 minutes")
   - `language`: one of [{_VALID_LANGUAGES}] — ONLY if the user explicitly requested a language (e.g. "in hindi", "hindi mein", "gujarati ma", "in gujarati"). If the transcript is written in Devanagari/Gujarati script without saying the language name, still set `language` to null unless they explicitly ask for it (Pass 2 Judge will match the transcript script automatically).
   - `visual_style`: one of [{_VALID_STYLES}]
     ("3d" / "pixar" -> "3d_animation", "2d" / "cartoon" -> "2d_cartoon", "anime" -> "2d_anime", "comic" -> "comic_explainer", "real" / "live action" -> "real_person")
   - `aspect_ratio`: one of [{_VALID_ASPECTS}] ("vertical"/"portrait"/"9:16" -> "9:16", "horizontal"/"landscape"/"wide"/"16:9" -> "16:9", "square"/"1:1" -> "1:1")
   - `voice_mode`: "multi_voice" or "narrator" (only if stated)
   - `include_sfx`: true/false (only if stated)
   - `include_follow_cta`: true/false (only if stated)
   - `target_platforms`: subset of [{_VALID_PLATFORMS}] ("insta"/"ig"/"reels" -> "instagram", "yt"/"shorts"/"youtube" -> "youtube", "fb"/"facebook" -> "facebook")
4. Clean up `topic` into a concise, vivid English/original-language premise preserving the exact subject and hook spoken by the user.

Return JSON matching the exact schema."""

    user_prompt = f"Spoken transcript:\n\"\"\"{transcript.strip()}\"\"\""
    return [
        LLMMessage(role="system", content=system_prompt),
        LLMMessage(role="user", content=user_prompt),
    ]


def build_slot_judge_messages(
    *,
    transcript: str,
    topic: str,
    user_slots: dict[str, Any],
    missing_fields: list[str],
) -> list[LLMMessage]:
    """Pass 2: LLM-as-Judge fills ONLY missing fields based on topic/title and reel craft."""
    system_prompt = f"""You are the Lead Creative Producer Judge for StoryFlow.
A user spoke a short video request. Some fields were explicitly chosen by the user and are LOCKED.
Your job is ONLY to decide the best value for each field in `missing_fields`.

DECISION RULES:
- Leave every locked user field untouched (you may echo null for locked fields; the server locks user choices automatically).
- Decide `title`: a punchy, scroll-stopping, 2-6 word title strictly in the locked/chosen `language` (Hindi -> natural Hindi or clean Hinglish; Gujarati -> natural Gujarati or clean Roman Gujarati; English -> English) and matching the tone of `visual_style` (flat 2D cartoon vs stylized 3D animation).
- Decide `genre`: pick the single best fit from [{_VALID_GENRES}].
- Decide `format` (ONLY if missing): judge directly from the topic/title whether it works best as:
  - "episodic" — rich narrative, mystery, horror, thriller, romance, historical saga, or multi-part cliffhanger potential
  - "single" — crisp fact, educational explainer, quick comedy gag, promo, or self-contained short moment
- Decide `episode_count` (ONLY if missing):
  - If format is "single" -> 1
  - If format is "episodic" -> 3 (or 2 for a tight two-parter)
- Decide `duration_preset` & `target_duration_seconds` (ONLY if missing):
  - Prefer "0-1 min" (60s) for Instagram Reels / YouTube Shorts / tight hooks; "1-2 min" (120s) for richer dramatic/educational stories. Allowed presets: [{_VALID_DURATIONS}].
- Decide `language` (ONLY if missing):
  - If transcript is in Hindi/Hinglish/Devanagari -> "Hindi"
  - If transcript is in Gujarati -> "Gujarati"
  - Otherwise -> "English"
- Decide `visual_style` (ONLY if missing): pick from [{_VALID_STYLES}]. Our unified Kaggle MiniMax H3 worker renders BOTH 2D cartoon and 3D animation cleanly. Default to "3d_animation" for cinematic/horror/storytelling/emotional topics; "2d_cartoon" for comedy/educational/informational/lighthearted topics; "2d_anime" for action/fantasy duels.
- Decide `aspect_ratio` (ONLY if missing): pick from [{_VALID_ASPECTS}]. Use "9:16" for instagram, youtube shorts, reels, or short vertical stories (<=90s); use "16:9" for long landscape-only stories.
- Decide `voice_mode` (ONLY if missing): "multi_voice" for narrative/dialogue stories; "narrator" for informational/educational/promotional explainers.
- Decide `include_sfx` (ONLY if missing): true for storytelling/horror/action/comedy; false only if dry corporate explainer.
- Decide `include_follow_cta` (ONLY if missing): true if episodic or social reel; false if self-contained film.
- Decide `target_platforms` (ONLY if missing): subset of [{_VALID_PLATFORMS}]. For short vertical reels default to ["instagram", "youtube"].
- For every field you decide, include a crisp 1-sentence explanation in `reasons[field_name]`.

Return JSON matching the exact schema."""

    user_prompt = (
        f"Transcript: {transcript.strip()}\n"
        f"Topic: {topic}\n"
        f"Locked user fields (DO NOT change): {json.dumps(user_slots, ensure_ascii=False)}\n"
        f"Missing fields to decide: {json.dumps(missing_fields)}"
    )
    return [
        LLMMessage(role="system", content=system_prompt),
        LLMMessage(role="user", content=user_prompt),
    ]


def build_social_metadata_messages(
    *,
    story: Story,
    platforms: list[str],
    episode_number: int,
    episode_title: str | None = None,
    episode_summary: str | None = None,
    visual_style: str = "3d_animation",
) -> list[LLMMessage]:
    """Generate platform-ready title, description, hashtags/tags, hook caption, and thumbnail prompt."""
    platform_label = ", ".join(platforms) if platforms else "instagram, youtube"
    is_episodic = story.format.value == "episodic"
    ep_context = (
        f"Episode {episode_number} of {story.episode_count}"
        + (f" — {episode_title}" if episode_title else "")
        if is_episodic
        else "Single standalone reel/video"
    )
    ep_summary_block = f"\nEpisode Summary: {episode_summary}" if episode_summary else ""
    synopsis_block = (story.synopsis or story.enhanced_prompt or story.user_prompt or "").strip()[:1200]

    system_prompt = f"""You are a viral short-form video packaging editor specializing in {platform_label}.
Write high-CTR publishing metadata in {story.language} (for Hindi/Gujarati, natural conversational Hinglish/English or native script is fine; keep tags crisp and searchable in lowercase without `#`).

RULES:
- `title`: <= 95 characters, curiosity-driven hook. For episodic videos include `Ep {episode_number}` or `Part {episode_number}`.
- `description`: 2-4 punchy sentences (<= 1800 chars) summarizing the hook without spoiling the ending, ending with a natural engagement prompt (and a follow-for-next-part line if episodic). Include 3-5 relevant hashtags at the end.
- `tags`: 6 to 10 short lowercase keyword tags (NO `#` symbol, no spaces longer than 2 words).
- `hook_caption`: 1 short opening caption line (<= 140 chars) viewers see in the first 3 seconds.
- `thumbnail_prompt`: Vivid, high-contrast, text-free key-art prompt describing the main character(s), dramatic lighting, focal prop, and emotion for an AI image generator. Match the story's visual style (flat 2D cartoon vs stylized 3D animation). NO text, NO letters, NO watermarks, NO logos in the image."""

    style_label = (
        "flat 2D vector cartoon animation with bold ink outlines"
        if visual_style in {"2d_cartoon", "comic_explainer", "storybook_2d"}
        else "stylized 2D anime animation"
        if visual_style == "2d_anime"
        else "natural live-action film frame"
        if visual_style == "real_person"
        else "stylized warm 3D Pixar-style animation"
    )
    user_prompt = (
        f"Story Title: {story.title}\n"
        f"Genre: {story.genre.value}\n"
        f"Visual Style: {style_label}\n"
        f"Language: {story.language}\n"
        f"Format: {ep_context}\n"
        f"Target Platforms: {platform_label}\n"
        f"Synopsis / Premise:\n{synopsis_block}{ep_summary_block}"
    )
    return [
        LLMMessage(role="system", content=system_prompt),
        LLMMessage(role="user", content=user_prompt),
    ]
