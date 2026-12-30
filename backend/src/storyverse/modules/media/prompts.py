"""Prompt builders for video-matched thumbnails, character portraits, and clean spoken narration."""

from __future__ import annotations

import re
from typing import Any

from storyverse.integrations.audio.base import SpeechSegment
from storyverse.integrations.audio.deepgram import CHARACTER_VOICE_POOL
from storyverse.modules.characters.models import Character
from storyverse.modules.scripts.models import Episode
from storyverse.modules.stories.models import Story

# Deliberately calibrated for AI VIDEO consistency (Agnes / ZSky / Wan2.1-1.3B / Cloudflare):
# clean readable shapes, solid outfit colors, simple uncluttered backgrounds, soft shading —
# NO hyper-detailed pore/fabric noise or lens-flare clutter that melts during video motion.
_STYLE_GUIDES: dict[str, str] = {
    "2d_cartoon": (
        "clean modern 2D animated series still, crisp uniform ink outlines, flat cel shading, "
        "bold readable solid outfit colors, simple expressive faces, uncluttered softly painted "
        "background, matches animated video frame aesthetic"
    ),
    "2d_animation": (
        "clean stylized 2D animation film frame, clear line art, smooth cel-shaded colors, "
        "expressive silhouette, simple atmospheric background, cohesive animated video look"
    ),
    "comic_explainer": (
        "flat 2D minimalist webcomic illustration on a clean white background, round cream heads, "
        "dot eyes, thin crisp black ink limbs, solid-color simple outfits, soft muted pastel props"
    ),
    "storybook_2d": (
        "clean flat 2D illustrated storybook frame, clear dark ink outlines, harmonious warm pastel "
        "palette, simplified uncluttered shapes, expressive characters"
    ),
    "3d_animation": (
        "clean stylized 3D animated short frame, smooth simplified surfaces, soft even studio lighting, "
        "readable shapes and solid outfit colors, uncluttered background, matches AI animated video"
    ),
    "real_person": (
        "clean natural live-action TV frame, soft even daylight, simple uncluttered background, "
        "clear framing, authentic natural colors, matches 720p AI video footage"
    ),
    "cinematic": (
        "clean animated film frame, simple readable composition, soft dramatic lighting, "
        "clear foreground subject, uncluttered background, cohesive AI video aesthetic"
    ),
}

_STAGE_BRACKET_RE = re.compile(r"\[[^\]]*\]")
_STAGE_PAREN_RE = re.compile(r"\([^)]*\)")
_STAGE_PREFIX_RE = re.compile(
    r"^\s*(?:INT\.|EXT\.|INT/EXT\.|I/E\.|CUT TO:|FADE IN:|FADE OUT:|DISSOLVE TO:|CLOSE UP:|WIDE SHOT:|CAMERA:|SFX:|BGM:|AMBIENCE:|MUSIC:|NOTE:|SCENE\s+\d+\b).*$",
    re.IGNORECASE,
)
_SPEAKER_LABEL_RE = re.compile(r"^\s*[A-Z][A-Z0-9_ ]{1,24}:\s*")
_MARKDOWN_DECOR_RE = re.compile(r"[*_`#]+")
_FEMALE_HINT_WORDS = ("woman", "girl", "lady", "mother", "mom", "queen", "princess", "sister", "daughter", "wife", "female", "she ", "her ", "aunt", "grandma")
_MALE_HINT_WORDS = ("man", "boy", "king", "prince", "brother", "father", "dad", "husband", "son", "male", "he ", "his ", "uncle", "grandpa", "beard", "mustache")
_FEMALE_VOICES = ("aura-2-asteria-en", "aura-2-hera-en", "aura-2-luna-en", "aura-2-athena-en", "aura-2-thalia-en")
_MALE_VOICES = ("aura-2-apollo-en", "aura-2-orpheus-en", "aura-2-arcas-en", "aura-2-zeus-en", "aura-2-hermes-en", "aura-2-orion-en")


def _resolve_style_guide(style: str) -> str:
    key = style.strip().lower()
    if key == "2d_anime":
        return _STYLE_GUIDES["2d_animation"]
    return _STYLE_GUIDES.get(key, _STYLE_GUIDES["2d_animation"])


def build_thumbnail_prompt(
    story: Story,
    *,
    style: str = "2d_animation",
    custom_prompt: str | None = None,
) -> str:
    """Build a crisp, video-matched, text-free key-art prompt for a story thumbnail."""
    if custom_prompt and custom_prompt.strip():
        return custom_prompt.strip()

    style_desc = _resolve_style_guide(style)
    premise = (story.synopsis or story.enhanced_prompt or story.user_prompt or story.seed_keyword or "").strip()
    premise_snippet = premise[:360].replace("\n", " ")

    lead_characters = ""
    if story.character_arcs:
        char_snippets: list[str] = []
        for arc in story.character_arcs[:3]:
            if not isinstance(arc, dict):
                continue
            name = str(arc.get("name", "")).strip()
            if not name:
                continue
            vis = str(arc.get("visual_description") or "").strip()[:90]
            char_snippets.append(f"{name} ({vis})" if vis else name)
        if char_snippets:
            lead_characters = f" Featuring {', '.join(char_snippets)}."

    return (
        f"Clean 16:9 video frame thumbnail for '{story.title}' ({story.genre.value}): "
        f"{premise_snippet}{lead_characters} "
        f"Style: {style_desc}. Simple readable foreground subject, bold clear composition, "
        "no text, no letters, no watermark, no logos, no hyperrealism, no visual clutter."
    )


def build_character_portrait_prompt(
    character: Character,
    story: Story | None = None,
    *,
    style: str = "2d_animation",
    custom_prompt: str | None = None,
) -> str:
    """Build a clean, neutral-background character reference sheet prompt tuned for video sync."""
    if custom_prompt and custom_prompt.strip():
        return custom_prompt.strip()

    style_desc = _resolve_style_guide(style)
    desc = (character.description or "").strip()
    if not desc:
        desc = f"Distinctive {story.genre.value if story else 'animated'} main character with a simple memorable outfit."

    return (
        f"Clean character reference portrait of {character.name}: {desc}. "
        f"Style: {style_desc}. Centered upper-body to three-quarter framing facing slightly forward, "
        "clear visible face and outfit colors, plain soft solid neutral background (no busy scenery), "
        "even clean lighting, no text, no watermark, no split screen, no hyperrealism."
    )


def _normalize_speaker(name: str) -> str:
    return name.strip().upper()


def _pick_hinted_voice(character: Character, narrator_voice: str, used: set[str]) -> str | None:
    desc = f" {character.name} {character.description or ''} ".lower()
    wants_female = any(w in desc for w in _FEMALE_HINT_WORDS)
    wants_male = any(w in desc for w in _MALE_HINT_WORDS)
    preferred: tuple[str, ...] = ()
    if wants_female and not wants_male:
        preferred = _FEMALE_VOICES
    elif wants_male and not wants_female:
        preferred = _MALE_VOICES
    if not preferred:
        return None
    for v in preferred:
        if v != narrator_voice and v not in used:
            return v
    for v in preferred:
        if v != narrator_voice:
            return v
    return None


def _assign_voice_map(
    characters: list[Character],
    narrator_voice: str,
) -> dict[str, str]:
    """Map normalized character names to distinct Deepgram Aura voices matching character hints."""
    voice_map: dict[str, str] = {"NARRATOR": narrator_voice}
    used: set[str] = {narrator_voice}
    pool = [v for v in CHARACTER_VOICE_POOL if v != narrator_voice] or list(CHARACTER_VOICE_POOL)
    pool_idx = 0

    for char in characters:
        key = _normalize_speaker(char.name)
        if not key:
            continue
        if char.voice_id and char.voice_id.strip():
            chosen = char.voice_id.strip()
        else:
            chosen = _pick_hinted_voice(char, narrator_voice, used) or ""
            if not chosen:
                while pool_idx < len(pool) and pool[pool_idx] in used:
                    pool_idx += 1
                chosen = pool[pool_idx % len(pool)]
                pool_idx += 1
        voice_map[key] = chosen
        used.add(chosen)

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
    assigned = pool[len(voice_map) % len(pool)]
    voice_map[key] = assigned
    return assigned


def clean_spoken_text(raw: str) -> str:
    """Strip stage directions, SFX tags, camera cues, parentheticals, and speaker labels before TTS."""
    if not raw or not raw.strip():
        return ""
    kept_lines: list[str] = []
    for line in raw.splitlines():
        s = line.strip()
        if not s:
            continue
        if _STAGE_PREFIX_RE.match(s):
            continue
        s = _STAGE_BRACKET_RE.sub(" ", s)
        s = _STAGE_PAREN_RE.sub(" ", s)
        s = _SPEAKER_LABEL_RE.sub("", s)
        s = _MARKDOWN_DECOR_RE.sub("", s)
        s = re.sub(r"\s+", " ", s).strip(" -—:;")
        if s and any(ch.isalnum() for ch in s):
            kept_lines.append(s)
    return " ".join(kept_lines).strip()


def extract_spoken_beats_from_scene(scene: dict[str, Any]) -> list[tuple[str, str, str]]:
    """Extract ONLY speakable `(anchor, speaker, clean_text)` beats from a script scene.

    Rules:
    - Speaks `narration` (clean voiceover field) + `dialogue[].line`.
    - NEVER reads `action_opening`, `action_closing`, `slugline`, `direction`, or `visual_summary`
      aloud — those drive AI video visuals and Foley SFX only!
    - Emergency fallback: if a scene has zero narration AND zero dialogue, gently uses
      sanitized `action_opening` only so the scene isn't dead silent.
    """
    beats: list[tuple[str, str, str]] = []

    narration_raw = str(scene.get("narration") or "").strip()
    if narration_raw:
        clean_nar = clean_spoken_text(narration_raw)
        if clean_nar:
            beats.append(("narration", "NARRATOR", clean_nar))

    for d_idx, line_obj in enumerate(scene.get("dialogue") or []):
        if not isinstance(line_obj, dict):
            continue
        speaker = str(line_obj.get("speaker") or "NARRATOR").strip() or "NARRATOR"
        spoken = clean_spoken_text(str(line_obj.get("line") or ""))
        if spoken:
            beats.append((f"dialogue:{d_idx}", speaker, spoken))

    # Emergency fallback ONLY for completely dialogue-free & narration-free legacy scenes.
    if not beats:
        fallback = clean_spoken_text(str(scene.get("action_opening") or ""))
        if fallback:
            beats.append(("opening", "NARRATOR", fallback))

    return beats


def build_episode_speech_segments(
    episode: Episode,
    *,
    characters: list[Character],
    narrator_voice: str,
    multi_voice: bool = True,
    include_title: bool = False,
) -> list[SpeechSegment]:
    """Convert an episode's SPOKEN lines (narration + dialogue ONLY) into TTS speech segments."""
    segments: list[SpeechSegment] = []
    voice_map = _assign_voice_map(characters, narrator_voice) if multi_voice else {}

    if include_title:
        title_text = clean_spoken_text(episode.title or f"Episode {episode.episode_number}")
        if title_text:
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
            for _anchor, speaker, spoken in extract_spoken_beats_from_scene(scene):
                if speaker.upper() in {"NARRATOR", "VOICEOVER", "VO", "V.O."}:
                    voice = narrator_voice
                else:
                    voice = (
                        _get_or_assign_voice(speaker, voice_map, narrator_voice)
                        if multi_voice
                        else narrator_voice
                    )
                segments.append(SpeechSegment(text=spoken, voice=voice, speaker=speaker))
        return segments

    # Fallback to sanitized raw script text if scenes JSON isn't present.
    raw_script = clean_spoken_text(episode.script_text or "")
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
    include_title: bool = True,
) -> list[SpeechSegment]:
    """Convert an entire story's SPOKEN lines into TTS speech segments (never reads backgrounds)."""
    segments: list[SpeechSegment] = []
    if include_title and story.title.strip():
        segments.append(
            SpeechSegment(text=f"{story.title.strip()}.", voice=narrator_voice, speaker="NARRATOR")
        )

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
        cleaned = clean_spoken_text(story.synopsis)
        if cleaned:
            segments.append(SpeechSegment(text=cleaned, voice=narrator_voice, speaker="NARRATOR"))
    if story.episode_plans:
        for plan in story.episode_plans:
            if not isinstance(plan, dict):
                continue
            summary = clean_spoken_text(str(plan.get("summary") or ""))
            if summary:
                segments.append(
                    SpeechSegment(text=summary, voice=narrator_voice, speaker="NARRATOR")
                )
    if not segments or (include_title and len(segments) == 1):
        fallback_text = clean_spoken_text(story.enhanced_prompt or story.user_prompt or story.seed_keyword or "")
        if fallback_text:
            segments.append(
                SpeechSegment(text=fallback_text, voice=narrator_voice, speaker="NARRATOR")
            )

    return segments
