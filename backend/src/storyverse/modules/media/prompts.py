"""Prompt builders for story thumbnails, character portraits, and narration text."""

from __future__ import annotations

from typing import Any

from storyverse.integrations.audio.base import SpeechSegment
from storyverse.integrations.audio.deepgram import CHARACTER_VOICE_POOL
from storyverse.modules.characters.models import Character
from storyverse.modules.scripts.models import Episode
from storyverse.modules.stories.models import Story

_STYLE_GUIDES: dict[str, str] = {
    "3d_animation": "stylized 3D animated film still, Pixar-inspired cinematic lighting, rich textures, volumetric atmosphere",
    "2d_animation": "high-end 2D hand-painted anime film illustration, crisp line art, lush atmospheric backgrounds",
    "real_person": "cinematic live-action film still, 35mm anamorphic lens, shallow depth of field, natural film grain",
    "cinematic": "cinematic movie key art, dramatic lighting, ultra-detailed environment, rich color grading",
}


def build_thumbnail_prompt(
    story: Story,
    *,
    style: str = "3d_animation",
    custom_prompt: str | None = None,
) -> str:
    """Build a crisp, text-free key-art prompt for a story thumbnail."""
    if custom_prompt and custom_prompt.strip():
        return custom_prompt.strip()

    style_desc = _STYLE_GUIDES.get(style.strip().lower(), _STYLE_GUIDES["3d_animation"])
    premise = (story.synopsis or story.enhanced_prompt or story.user_prompt or story.seed_keyword or "").strip()
    premise_snippet = premise[:420].replace("\n", " ")

    lead_characters = ""
    if story.character_arcs:
        names = [
            str(arc.get("name", "")).strip()
            for arc in story.character_arcs[:3]
            if isinstance(arc, dict) and str(arc.get("name", "")).strip()
        ]
        if names:
            lead_characters = f" Featuring {', '.join(names)}."

    return (
        f"Story cover art for '{story.title}', genre: {story.genre.value}. "
        f"{premise_snippet}{lead_characters} "
        f"Visual style: {style_desc}. Wide 16:9 composition, iconic focal point, "
        "dramatic storytelling lighting, no text, no letters, no watermark, no logos."
    )


def build_character_portrait_prompt(
    character: Character,
    story: Story | None = None,
    *,
    style: str = "3d_animation",
    custom_prompt: str | None = None,
) -> str:
    """Build a consistent portrait prompt for a single character."""
    if custom_prompt and custom_prompt.strip():
        return custom_prompt.strip()

    style_desc = _STYLE_GUIDES.get(style.strip().lower(), _STYLE_GUIDES["3d_animation"])
    desc = (character.description or "").strip()
    world_ctx = ""
    if story is not None:
        world_ctx = f" From a {story.genre.value} story titled '{story.title}'."

    if not desc:
        desc = f"Memorable {story.genre.value if story else 'cinematic'} character."

    return (
        f"Character portrait of {character.name}: {desc}.{world_ctx} "
        f"Visual style: {style_desc}. Head-and-shoulders framing, expressive face, "
        "clean softly blurred background matching the story world, crisp rim lighting, "
        "no text, no watermark, no split screen."
    )


def _normalize_speaker(name: str) -> str:
    return name.strip().upper()


def _assign_voice_map(
    characters: list[Character],
    narrator_voice: str,
) -> dict[str, str]:
    """Map normalized character names to distinct Deepgram Aura voices."""
    voice_map: dict[str, str] = {"NARRATOR": narrator_voice}
    pool = [v for v in CHARACTER_VOICE_POOL if v != narrator_voice] or list(CHARACTER_VOICE_POOL)
    pool_idx = 0

    for char in characters:
        key = _normalize_speaker(char.name)
        if not key:
            continue
        if char.voice_id and char.voice_id.strip():
            voice_map[key] = char.voice_id.strip()
        else:
            voice_map[key] = pool[pool_idx % len(pool)]
            pool_idx += 1

    return voice_map


def _get_or_assign_voice(
    speaker: str,
    voice_map: dict[str, str],
    narrator_voice: str,
) -> str:
    key = _normalize_speaker(speaker)
    if not key or key in {"NARRATOR", "VOICEOVER", "VO", "V.O."}:
        return narrator_voice
    if key in voice_map:
        return voice_map[key]
    pool = [v for v in CHARACTER_VOICE_POOL if v != narrator_voice] or list(CHARACTER_VOICE_POOL)
    # Deterministic assignment based on current map size
    assigned = pool[len(voice_map) % len(pool)]
    voice_map[key] = assigned
    return assigned


def build_episode_speech_segments(
    episode: Episode,
    *,
    characters: list[Character],
    narrator_voice: str,
    multi_voice: bool = True,
    include_title: bool = True,
) -> list[SpeechSegment]:
    """Convert an episode's structured screenplay scenes into TTS speech segments."""
    segments: list[SpeechSegment] = []
    voice_map = _assign_voice_map(characters, narrator_voice) if multi_voice else {}

    if include_title:
        title_text = episode.title or f"Episode {episode.episode_number}"
        segments.append(
            SpeechSegment(
                text=f"Episode {episode.episode_number}: {title_text}.",
                voice=narrator_voice,
                speaker="NARRATOR",
            )
        )

    scenes: list[dict[str, Any]] = list(episode.script_scenes or [])
    if scenes:
        for scene in scenes:
            opening = str(scene.get("action_opening") or "").strip()
            if opening:
                segments.append(
                    SpeechSegment(text=opening, voice=narrator_voice, speaker="NARRATOR")
                )

            for line_obj in scene.get("dialogue") or []:
                if not isinstance(line_obj, dict):
                    continue
                speaker = str(line_obj.get("speaker") or "NARRATOR").strip()
                spoken = str(line_obj.get("line") or "").strip()
                if not spoken:
                    continue
                voice = (
                    _get_or_assign_voice(speaker, voice_map, narrator_voice)
                    if multi_voice
                    else narrator_voice
                )
                segments.append(SpeechSegment(text=spoken, voice=voice, speaker=speaker))

            closing = str(scene.get("action_closing") or "").strip()
            if closing:
                segments.append(
                    SpeechSegment(text=closing, voice=narrator_voice, speaker="NARRATOR")
                )
        return segments

    # Fallback to raw script text if scenes JSON isn't present
    raw_script = (episode.script_text or "").strip()
    if raw_script:
        segments.append(SpeechSegment(text=raw_script, voice=narrator_voice, speaker="NARRATOR"))
    return segments


def build_story_speech_segments(
    story: Story,
    episodes: list[Episode],
    characters: list[Character],
    *,
    narrator_voice: str,
    multi_voice: bool = True,
) -> list[SpeechSegment]:
    """Convert an entire story (all scripted episodes, or outline fallback) to speech segments."""
    segments: list[SpeechSegment] = [
        SpeechSegment(text=f"{story.title}.", voice=narrator_voice, speaker="NARRATOR")
    ]

    ordered_episodes = sorted(episodes, key=lambda ep: ep.episode_number)
    scripted_episodes = [ep for ep in ordered_episodes if ep.script_scenes or (ep.script_text and ep.script_text.strip())]

    if scripted_episodes:
        multi_episode = len(scripted_episodes) > 1
        for ep in scripted_episodes:
            segments.extend(
                build_episode_speech_segments(
                    ep,
                    characters=characters,
                    narrator_voice=narrator_voice,
                    multi_voice=multi_voice,
                    include_title=multi_episode,
                )
            )
        return segments

    # Fallback if the user hasn't drafted episode scripts yet: narrate outline / premise.
    if story.synopsis and story.synopsis.strip():
        segments.append(
            SpeechSegment(text=story.synopsis.strip(), voice=narrator_voice, speaker="NARRATOR")
        )
    if story.episode_plans:
        for plan in story.episode_plans:
            if not isinstance(plan, dict):
                continue
            ep_num = plan.get("episode_number")
            title = str(plan.get("title") or "").strip()
            summary = str(plan.get("summary") or "").strip()
            if summary:
                heading = f"Episode {ep_num}, {title}. " if ep_num and title else ""
                segments.append(
                    SpeechSegment(
                        text=f"{heading}{summary}",
                        voice=narrator_voice,
                        speaker="NARRATOR",
                    )
                )
    if len(segments) == 1:
        fallback_text = (story.enhanced_prompt or story.user_prompt or story.seed_keyword or "").strip()
        if fallback_text:
            segments.append(
                SpeechSegment(text=fallback_text, voice=narrator_voice, speaker="NARRATOR")
            )

    return segments
