"""Prompt templates for Story Creation (idea generation and prompt enhancement)."""

from __future__ import annotations

from storyverse.integrations.llm.base import LLMMessage
from storyverse.modules.stories.models import Genre, StoryFormat


def build_idea_generation_messages(
    *,
    keyword: str,
    genre: Genre,
    story_format: StoryFormat,
    language: str,
    episode_count: int | None = None,
) -> list[LLMMessage]:
    """Build LLM messages to generate a fresh story idea from a seed keyword."""
    format_desc = (
        f"an episodic series ({episode_count} episodes)"
        if story_format == StoryFormat.EPISODIC and episode_count
        else "an episodic series"
        if story_format == StoryFormat.EPISODIC
        else "a single self-contained story"
    )
    system = (
        "You are a hit Bollywood short-form writer creating punchy, super-engaging Indian stories "
        "for YouTube Shorts / Instagram Reels (2–3 min dialogue-driven animated videos). "
        "Think classic Bollywood heart, humor, swagger, family warmth, chai-tapri/bazaar energy, "
        "sharp rivalry, clever street-smart twists, and memorable characters talking like real Indians. "
        "Keep every story grounded, relatable, fun, and easy to follow — NO weird abstract plots, "
        "NO stiff Western textbook tone, NO confusing sci-fi lore dumps. "
        "Write all output strictly in the requested language."
    )
    user = (
        f"Seed keyword: {keyword}\n"
        f"Genre: {genre.value}\n"
        f"Format: {format_desc}\n"
        f"Language: {language}\n\n"
        "Create one compelling story concept built around the seed keyword. "
        "Include a crisp title, a 2-3 sentence story idea with a protagonist, inciting incident, "
        "and central conflict, a one-sentence logline, and an opening visual hook suitable for video."
    )
    return [LLMMessage(role="system", content=system), LLMMessage(role="user", content=user)]


def build_prompt_enhancement_messages(
    *,
    prompt: str,
    genre: Genre,
    story_format: StoryFormat,
    language: str,
    episode_count: int | None = None,
    target_duration_seconds: int | None = None,
) -> list[LLMMessage]:
    """Build LLM messages to enrich a user's rough story prompt."""
    format_desc = (
        f"episodic ({episode_count} episodes)"
        if story_format == StoryFormat.EPISODIC and episode_count
        else story_format.value
    )
    duration_line = (
        f"Target duration per episode: ~{max(1, round(target_duration_seconds / 60))} minute(s)\n"
        if target_duration_seconds
        else ""
    )
    system = (
        "You are a Bollywood dialogue doctor sharpening a premise for a snappy, dialogue-driven "
        "animated Indian short video. Preserve the user's exact core idea while adding real Indian "
        "flavor, relatable stakes, witty banter, emotional punch, and a satisfying twist or payoff. "
        "Keep cast compact (2–4 characters max) and locations simple (1–2 lively Indian settings like "
        "a chai stall, market shop, home courtyard, college canteen, or street corner). "
        "Avoid weird clichés or bloated prose. Write strictly in the requested language."
    )
    user = (
        f"Original prompt:\n{prompt}\n\n"
        f"Genre: {genre.value}\n"
        f"Format: {format_desc}\n"
        f"{duration_line}"
        f"Language: {language}\n\n"
        "Return an enhanced, production-ready story prompt (3-5 focused sentences), "
        "a suggested title, and 2-4 concise bullet notes explaining what you strengthened."
    )
    return [LLMMessage(role="system", content=system), LLMMessage(role="user", content=user)]
