"""Clean 2D Comic Explainer & 2D Storybook video reel planner (zero video-gen distortion, $0)."""

from __future__ import annotations

import asyncio
import logging
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

from storyverse.config import settings
from storyverse.integrations.llm.base import LLMMessage, LLMProvider
from storyverse.modules.characters.models import Character
from storyverse.modules.scripts.models import Episode
from storyverse.modules.stories.models import Story

logger = logging.getLogger(__name__)

ComicVisualStyle = Literal[
    "comic_explainer",
    "storybook_2d",
    "2d_animation",
    "3d_animation",
    "real_person",
]
ComicEffect = Literal["stamp_slam", "dust_puff", "sparkles", "shake", "dizzy", "pan_zoom"]
ComicCamera = Literal["zoom_in", "zoom_out", "pan_left", "pan_right"]
ComicArchetype = Literal[
    "setup",
    "walkout",
    "reaction_split",
    "mistake",
    "doorway_sendoff",
    "brain_idea",
    "stopwatch_return",
    "running_discount",
    "cash_stamp",
    "shop_counter",
    "calendar_loss",
    "cash_box_leak",
    "product_macro",
    "shop_compare",
    "clever",
    "payoff",
]
ComicStampTone = Literal["red", "gold", "green"]
ComicTheme = Literal["warm", "cool"]
ComicProp = Literal["boomerang", "prism", "scroll", "key"]

_ARCHETYPE_ROTATION: tuple[ComicArchetype, ...] = (
    "walkout",
    "reaction_split",
    "mistake",
    "doorway_sendoff",
    "brain_idea",
    "product_macro",
    "shop_compare",
    "stopwatch_return",
    "running_discount",
    "cash_stamp",
    "shop_counter",
    "calendar_loss",
    "cash_box_leak",
    "clever",
)

_COOL_ARCHETYPES: frozenset[str] = frozenset(
    {
        "doorway_sendoff",
        "brain_idea",
        "stopwatch_return",
        "running_discount",
        "cash_stamp",
        "shop_counter",
        "product_macro",
        "shop_compare",
        "clever",
        "payoff",
    }
)


def _infer_archetype(text: str, index: int, total: int) -> ComicArchetype:
    """Pick a visual-metaphor archetype matching the beat's narrative intent."""
    if index == 0:
        return "setup"
    if index == total - 1:
        return "payoff"
    s = text.lower()
    if any(w in s for w in ("brain", "idea", "think", "mind", "question", "sawaal", "dimag", "clue", "realize")):
        return "brain_idea"
    if any(w in s for w in ("minute", "clock", "timer", "stopwatch", "wait", "second", "hour", "waqt")):
        return "stopwatch_return"
    if any(w in s for w in ("month", "calendar", "30 day", "year", "loss", "mahina", "hisab")):
        return "calendar_loss"
    if any(w in s for w in ("counter", "daily", "traffic", "crowd", "customer", "roz", "grahak")):
        return "shop_counter"
    if any(w in s for w in ("paid", "bill", "stamp", "receipt", "approved", "locked", "seal")):
        return "cash_stamp"
    if any(w in s for w in ("cash", "money", "profit", "safe", "vault", "box", "trunk", "galla", "treasure", "rupee", "₹")):
        return "cash_box_leak"
    if any(w in s for w in ("compare", "rival", "other shop", " vs ", "versus", "cheap", "sasta", "choice")):
        return "shop_compare"
    if any(w in s for w in ("zoom", "inspect", "quality", "check", "detail", "magnif", "stitch", "sole")):
        return "product_macro"
    if any(w in s for w in ("run", "sprint", "rush", "hurry", "discount", "bhaag", "chase")):
        return "running_discount"
    if any(w in s for w in ("angry", "scold", "rain", "sad", "sweat", "fear", "worry", "storm")):
        return "reaction_split"
    if any(w in s for w in ("mistake", "never", "stop", "danger", "error", "galti", "wrong", "trap", "don't")):
        return "mistake"
    if any(w in s for w in ("door", "goodbye", "bye", "send", "smile", "welcome", "exit", "leave", "wave")):
        return "doorway_sendoff"
    if any(w in s for w in ("walk", "out", "gone", "bagal", "away")):
        return "walkout"
    return _ARCHETYPE_ROTATION[index % len(_ARCHETYPE_ROTATION)]


def _infer_prop(genre: str) -> ComicProp:
    g = genre.lower()
    if any(k in g for k in ("sci", "mystery", "fantasy")):
        return "prism"
    if any(k in g for k in ("hist", "edu", "info")):
        return "scroll"
    if any(k in g for k in ("thrill", "horror")):
        return "key"
    return "boomerang"

# Carefully tuned to produce the crisp, clean, distortion-free 2D stick-figure webcomic
# look (matching test-storyflow.mp4): round cream heads, thin black limbs, solid-color
# outfits, soft desaturated pastel backgrounds, crisp dark ink outlines, NO text inside images.
_REEL_STYLE_GUIDES: dict[str, str] = {
    "comic_explainer": (
        "flat 2D minimalist webcomic illustration on a clean pure-white background, charming "
        "expressive stick-figure cartoon characters with simple round pale-cream heads, tiny "
        "dot eyes, expressive curved eyebrows and mouths, thin crisp black ink arms and legs, "
        "simple flat solid-color clothing (like a vest, turban, kurta, or coat) with bold dark "
        "ink outlines, soft muted pastel background props (terracotta, sage green, warm beige, "
        "light grey linework) so characters stand out clearly, hand-drawn Indian/global explainer "
        "comic strip aesthetic, crisp vector-like clarity, NO text, NO letters, NO numbers, "
        "NO speech bubbles, NO captions, NO stamps, NO watermarks, NO photorealism, NO 3D shading"
    ),
    "storybook_2d": (
        "clean flat 2D illustrated storybook frame, charming modern vector cartoon art style, "
        "bold readable dark ink outlines, warm harmonious pastel palette, clean simplified "
        "backgrounds, clear expressive character silhouettes and emotions, children's/explainer "
        "animated short quality, NO text, NO letters, NO speech bubbles, NO watermarks, NO 3D"
    ),
    "2d_animation": (
        "high-end 2D hand-painted anime film frame, clean expressive line art, warm atmospheric "
        "lighting, vivid readable character silhouettes, NO text, NO speech bubbles, NO watermarks"
    ),
    "3d_animation": (
        "stylized 3D animated short film still, soft cinematic lighting, charming expressive "
        "characters, crisp readable composition, NO text, NO speech bubbles, NO watermarks"
    ),
    "real_person": (
        "cinematic live-action film still, 35mm lens, shallow depth of field, warm natural light, "
        "clear emotional action, NO text, NO subtitles, NO watermarks"
    ),
}

_DEFAULT_EFFECTS: tuple[ComicEffect, ...] = (
    "pan_zoom",
    "stamp_slam",
    "dust_puff",
    "sparkles",
    "shake",
    "dizzy",
)

_DEFAULT_CAMERAS: tuple[ComicCamera, ...] = (
    "zoom_in",
    "pan_right",
    "zoom_out",
    "pan_left",
)


class _LLMComicPanel(BaseModel):
    panel_number: int = Field(ge=1, le=24)
    scene_number: int = Field(default=1, ge=1)
    visual_description: str = Field(min_length=12, max_length=500)
    caption: str = Field(min_length=3, max_length=180)
    speaker: str = Field(default="NARRATOR", max_length=80)
    stamp_text: str | None = Field(default=None, max_length=48)
    stamp_tone: ComicStampTone | None = None
    archetype: ComicArchetype | None = None
    speech_bubble: str | None = Field(default=None, max_length=64)
    metric_text: str | None = Field(default=None, max_length=18)
    theme: ComicTheme | None = None
    prop: ComicProp | None = None
    effect: ComicEffect = "pan_zoom"
    camera: ComicCamera = "zoom_in"
    weight: float = Field(default=1.0, ge=0.5, le=3.0)


class _LLMComicReelPlan(BaseModel):
    hook_banner: str = Field(min_length=3, max_length=90)
    punchline_banner: str = Field(min_length=3, max_length=90)
    character_style_sheet: str = Field(default="", max_length=400)
    panels: list[_LLMComicPanel] = Field(min_length=2, max_length=24)


def _build_default_character_sheet(characters: list[Character]) -> str:
    """Create a concise, repeatable 2D visual description so outfits/colors stay locked across panels."""
    parts: list[str] = []
    palette_hints = (
        "orange-terracotta outfit",
        "sage-green outfit",
        "navy-blue coat",
        "golden-yellow tunic",
    )
    for idx, c in enumerate(characters[:4]):
        desc = (c.description or "").strip()[:80]
        color = palette_hints[idx % len(palette_hints)]
        if desc:
            parts.append(f"{c.name}: round-head 2D character wearing {color} ({desc})")
        else:
            parts.append(f"{c.name}: round-head 2D character wearing {color}")
    return "; ".join(parts)


def _format_panel_prompt(
    visual_description: str,
    *,
    visual_style: str,
    genre: str,
    character_hint: str,
) -> str:
    guide = _REEL_STYLE_GUIDES.get(visual_style, _REEL_STYLE_GUIDES["comic_explainer"])
    char_clause = (
        f" Consistent recurring characters (keep exact outfit colors & silhouettes): {character_hint}."
        if character_hint
        else ""
    )
    return (
        f"{visual_description.strip().rstrip('.')}.{char_clause} "
        f"Mood: {genre}. Art style: {guide}."
    )


def _build_heuristic_panels(
    story: Story,
    episodes: list[Episode],
    characters: list[Character],
    *,
    panel_count: int,
    visual_style: str,
) -> dict[str, Any]:
    """Deterministic zero-latency 2D comic reel blueprint used as fallback or without LLM."""
    char_hint = _build_default_character_sheet(characters)

    beats: list[tuple[int, str, str, str]] = []  # (scene_num, speaker, caption, visual)
    for ep in sorted(episodes, key=lambda e: e.episode_number):
        for sc in ep.script_scenes or []:
            sc_num = int(sc.get("scene_number") or 1)
            opening = str(sc.get("action_opening") or "").strip()
            slug = str(sc.get("slugline") or "").strip()
            if opening:
                beats.append((sc_num, "NARRATOR", opening[:150], f"{slug}. {opening}"))
            for dl in (sc.get("dialogue") or [])[:3]:
                if not isinstance(dl, dict):
                    continue
                sp = str(dl.get("speaker") or "NARRATOR").strip()
                ln = str(dl.get("line") or "").strip()
                if ln:
                    beats.append((sc_num, sp, ln[:150], f"{sp} reacting expressively in {slug}: {ln}"))
            closing = str(sc.get("action_closing") or "").strip()
            if closing:
                beats.append((sc_num, "NARRATOR", closing[:150], f"Reaction beat: {closing}"))

    if not beats:
        premise = (story.synopsis or story.enhanced_prompt or story.user_prompt or story.title).strip()
        chunks = [p.strip() for p in premise.replace("\n", " ").split(".") if p.strip()]
        if not chunks:
            chunks = [premise]
        for idx, chunk in enumerate(chunks[:panel_count]):
            beats.append((idx + 1, "NARRATOR", chunk[:150], chunk))

    target = max(2, min(panel_count, 24))
    if len(beats) >= target:
        step = (len(beats) - 1) / max(1, target - 1)
        picked = [beats[round(i * step)] for i in range(target)]
    else:
        picked = list(beats)
        while len(picked) < target:
            last = picked[-1]
            picked.append((last[0], last[1], last[2], f"Close-up expressive reaction of {last[3]}"))

    panels: list[dict[str, Any]] = []
    default_prop = _infer_prop(story.genre.value)
    for idx, (sc_num, speaker, caption, visual) in enumerate(picked):
        is_conflict = idx == 1 or any(
            w in caption.lower()
            for w in ("don't", "never", "mistake", "wrong", "fall", "crash", "stop", "cut", "pillar", "trap", "mat karna", "galti")
        )
        is_ending = idx == len(picked) - 1
        effect: ComicEffect = (
            "stamp_slam"
            if is_conflict and idx % 2 == 0 or (idx == 0 and is_conflict)
            else ("sparkles" if is_ending else ("dizzy" if is_conflict else _DEFAULT_EFFECTS[idx % len(_DEFAULT_EFFECTS)]))
        )
        stamp_text = (
            "BIG MISTAKE!"
            if effect == "stamp_slam"
            else None
        )
        archetype = _infer_archetype(f"{visual} {caption}", idx, len(picked))
        theme: ComicTheme = "cool" if archetype in _COOL_ARCHETYPES else "warm"
        stamp_tone: ComicStampTone = (
            "red"
            if archetype in {"mistake", "calendar_loss", "reaction_split"}
            else ("green" if archetype == "cash_stamp" else "gold")
        )
        speech_bubble = (
            caption[:48]
            if speaker.upper() != "NARRATOR" and archetype in {"setup", "walkout", "doorway_sendoff", "clever"}
            else None
        )
        metric_text = (
            "5 MIN"
            if archetype == "stopwatch_return"
            else ("30 DAYS" if archetype == "calendar_loss" else ("?" if archetype == "brain_idea" else None))
        )
        panels.append(
            {
                "panel_number": idx + 1,
                "scene_number": sc_num,
                "image_prompt": _format_panel_prompt(
                    visual[:380],
                    visual_style=visual_style,
                    genre=story.genre.value,
                    character_hint=char_hint,
                ),
                "image_url": None,
                "caption": caption,
                "speaker": speaker,
                "stamp_text": stamp_text,
                "stamp_tone": stamp_tone,
                "archetype": archetype,
                "speech_bubble": speech_bubble,
                "metric_text": metric_text,
                "theme": theme,
                "prop": default_prop,
                "effect": effect,
                "camera": _DEFAULT_CAMERAS[idx % len(_DEFAULT_CAMERAS)],
                "weight": 1.0,
                "duration_seconds": 4.0,
                "start_sec": None,
                "end_sec": None,
            }
        )

    hook = story.title.upper()[:70]
    punchline = (
        f"EPISODE FINALE · {story.title.upper()[:45]}"
        if len(episodes) <= 1
        else f"TO BE CONTINUED · {story.title.upper()[:40]}"
    )
    return {
        "hook_banner": hook,
        "punchline_banner": punchline,
        "visual_style": visual_style,
        "layout": "split_2panel",
        "character_style_sheet": char_hint,
        "panels": panels,
    }


def apply_panel_timings(
    plan: dict[str, Any],
    *,
    total_duration_seconds: float | None,
    audio_timeline: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Scale panel durations using exact `audio_timeline` bounds when available, else weight-proportional."""
    panels = plan.get("panels") or []
    if not panels:
        return plan

    n = len(panels)
    if audio_timeline:
        ordered = sorted(audio_timeline, key=lambda b: float(b.get("start_sec") or 0.0))
        total_dur = float(total_duration_seconds or ordered[-1].get("end_sec") or 4.0 * n)
        if total_dur > 2.0:
            # Map panels evenly onto exact audio beat boundaries so cuts feel natural & crisp.
            cursor = 0.0
            for idx, p in enumerate(panels):
                if idx == n - 1:
                    end = total_dur
                else:
                    beat_idx = min(len(ordered) - 1, round(((idx + 1) * len(ordered)) / n) - 1)
                    raw_end = float(ordered[max(0, beat_idx)].get("end_sec") or ((idx + 1) * total_dur / n))
                    end = max(cursor + 1.5, min(total_dur - (n - 1 - idx) * 1.2, raw_end))
                p["start_sec"] = round(cursor, 3)
                p["end_sec"] = round(end, 3)
                p["duration_seconds"] = round(max(1.2, end - cursor), 2)
                cursor = end
            plan["total_duration_seconds"] = round(total_dur, 2)
            plan["exact_sync"] = True
            return plan

    if total_duration_seconds and total_duration_seconds > 2.0:
        total_weight = sum(max(0.5, float(p.get("weight") or 1.0)) for p in panels)
        cursor = 0.0
        for idx, p in enumerate(panels):
            w = max(0.5, float(p.get("weight") or 1.0))
            dur = max(1.8, (w / total_weight) * total_duration_seconds)
            end = total_duration_seconds if idx == n - 1 else cursor + dur
            p["start_sec"] = round(cursor, 3)
            p["end_sec"] = round(end, 3)
            p["duration_seconds"] = round(max(1.5, end - cursor), 2)
            cursor = end
    else:
        cursor = 0.0
        for p in panels:
            words = len(str(p.get("caption") or "").split())
            dur = round(max(3.0, min(8.0, (words / 2.6) + 1.5)), 2)
            p["start_sec"] = round(cursor, 3)
            p["end_sec"] = round(cursor + dur, 3)
            p["duration_seconds"] = dur
            cursor += dur

    plan["total_duration_seconds"] = round(sum(float(p["duration_seconds"]) for p in panels), 2)
    plan["exact_sync"] = False
    return plan


async def plan_comic_reel(
    story: Story,
    episodes: list[Episode],
    characters: list[Character],
    *,
    llm: LLMProvider | None,
    panel_count: int = 8,
    visual_style: ComicVisualStyle = "comic_explainer",
    layout: Literal["split_2panel", "single"] = "split_2panel",
    hook_override: str | None = None,
) -> dict[str, Any]:
    """Generate a structured 2D comic explainer / storybook blueprint (LLM + heuristic fallback)."""
    clamped_count = max(2, min(24, panel_count))
    base_plan = _build_heuristic_panels(
        story,
        episodes,
        characters,
        panel_count=clamped_count,
        visual_style=visual_style,
    )
    base_plan["layout"] = layout
    if hook_override and hook_override.strip():
        base_plan["hook_banner"] = hook_override.strip()[:90]

    char_hint = _build_default_character_sheet(characters)

    if llm is not None and settings.ai_model.strip():
        script_summary_parts: list[str] = []
        for ep in sorted(episodes, key=lambda e: e.episode_number):
            if not ep.script_scenes:
                continue
            script_summary_parts.append(f"EPISODE {ep.episode_number}: {ep.title or ''}")
            for sc in ep.script_scenes[:10]:
                lines = " | ".join(
                    f"{d.get('speaker')}: {str(d.get('line') or '')[:90]}"
                    for d in (sc.get("dialogue") or [])[:5]
                    if isinstance(d, dict)
                )
                script_summary_parts.append(
                    f"  Scene {sc.get('scene_number')} ({sc.get('slugline', '')}): "
                    f"{str(sc.get('action_opening') or '')[:180]} {lines} "
                    f"{str(sc.get('action_closing') or '')[:160]}"
                )
        source_text = (
            "\n".join(script_summary_parts)
            if script_summary_parts
            else (story.synopsis or story.enhanced_prompt or story.user_prompt or story.title)
        )

        style_instructions = (
            "Each panel is drawn in a clean minimalist 2D stick-figure webcomic style on a pure white "
            "background with soft pastel props (terracotta/sage/beige). Alternate funny/wrong 'DON'T' "
            "panels (use `stamp_slam`, `dizzy`, or `shake` + short red `stamp_text`) with smart/winning "
            "'DO' panels (use `sparkles` or `pan_zoom`) whenever using `split_2panel` layout. "
            if visual_style == "comic_explainer"
            else "Each panel is a crisp clean 2D flat storybook illustration with harmonious pastel colors. "
        )

        messages = [
            LLMMessage(
                role="system",
                content=(
                    f"You are a 2D animated comic-explainer director. Turn the story into EXACTLY "
                    f"{clamped_count} crisp sequential visual panels designed for a clean, zero-distortion "
                    "2D animated video with banner & comic FX overlays.\n"
                    f"{style_instructions}\n"
                    "Rules:\n"
                    "- `hook_banner`: short punchy uppercase scroll headline (4-9 words, same language as story).\n"
                    "- `punchline_banner`: short punchy closing/takeaway golden banner (3-7 words).\n"
                    "- `character_style_sheet`: lock 1-line exact outfit color/hat/silhouette for every recurring character.\n"
                    "- Each panel's `visual_description`: describe pose, facial expression, action, and pastel props. "
                    "NEVER include text, letters, numbers, stamps, or speech bubbles inside the image description.\n"
                    "- Keep `stamp_text` short (2-4 words) on key conflict/mistake panels only, and set `stamp_tone` ('red', 'gold', or 'green').\n"
                    "- Pick a fitting `archetype` visual metaphor for each panel ('setup', 'walkout', 'reaction_split', 'mistake', 'doorway_sendoff', 'brain_idea', 'stopwatch_return', 'running_discount', 'cash_stamp', 'shop_counter', 'calendar_loss', 'cash_box_leak', 'product_macro', 'shop_compare', 'clever', 'payoff'), `theme` ('warm' for conflict, 'cool' for solution), optional short `speech_bubble` (<=48 chars), and optional short `metric_text` (e.g. '5 MIN', '30 DAYS', '?').\n"
                    "- Vary `effect` ('stamp_slam', 'dust_puff', 'sparkles', 'shake', 'dizzy', 'pan_zoom') "
                    "and `camera` ('zoom_in', 'zoom_out', 'pan_left', 'pan_right')."
                ),
            ),
            LLMMessage(
                role="user",
                content=(
                    f"Title: {story.title}\nGenre: {story.genre.value}\nLanguage: {story.language}\n"
                    f"Layout: {layout}\n"
                    f"Characters: {char_hint or 'Create 1-2 distinct round-head 2D characters with clear outfit colors'}\n\n"
                    f"Story:\n{source_text[:4500]}"
                ),
            ),
        ]

        try:
            generated = await llm.generate_structured(
                messages,
                response_model=_LLMComicReelPlan,
                temperature=0.45,
            )
            locked_chars = generated.character_style_sheet.strip() or char_hint
            default_prop = _infer_prop(story.genre.value)
            panels: list[dict[str, Any]] = []
            gen_list = generated.panels[:clamped_count]
            for idx, p in enumerate(gen_list):
                arch = p.archetype or _infer_archetype(f"{p.visual_description} {p.caption}", idx, len(gen_list))
                theme: ComicTheme = p.theme or ("cool" if arch in _COOL_ARCHETYPES else "warm")
                stamp_tone: ComicStampTone = p.stamp_tone or (
                    "red" if arch in {"mistake", "calendar_loss", "reaction_split"} else ("green" if arch == "cash_stamp" else "gold")
                )
                panels.append(
                    {
                        "panel_number": idx + 1,
                        "scene_number": p.scene_number,
                        "image_prompt": _format_panel_prompt(
                            p.visual_description,
                            visual_style=visual_style,
                            genre=story.genre.value,
                            character_hint=locked_chars,
                        ),
                        "image_url": None,
                        "caption": p.caption.strip(),
                        "speaker": p.speaker.strip() or "NARRATOR",
                        "stamp_text": p.stamp_text.strip() if p.stamp_text else None,
                        "stamp_tone": stamp_tone,
                        "archetype": arch,
                        "speech_bubble": p.speech_bubble.strip() if p.speech_bubble else None,
                        "metric_text": p.metric_text.strip() if p.metric_text else None,
                        "theme": theme,
                        "prop": p.prop or default_prop,
                        "effect": p.effect,
                        "camera": p.camera,
                        "weight": p.weight,
                        "duration_seconds": 4.0,
                        "start_sec": None,
                        "end_sec": None,
                    }
                )
            base_plan = {
                "hook_banner": (
                    hook_override.strip()[:90]
                    if hook_override and hook_override.strip()
                    else generated.hook_banner.strip()
                ),
                "punchline_banner": generated.punchline_banner.strip(),
                "visual_style": visual_style,
                "layout": layout,
                "character_style_sheet": locked_chars,
                "panels": panels,
            }
        except Exception as exc:
            logger.warning("LLM comic reel planning failed (%s); using heuristic blueprint.", exc)

    return apply_panel_timings(
        base_plan,
        total_duration_seconds=story.audio_duration_seconds,
        audio_timeline=list(story.audio_timeline) if story.audio_timeline else None,
    )


def _convert_webm_to_mp4_sync(input_bytes: bytes) -> bytes:
    """Transcode browser-recorded WebM bytes to a universal H.264/AAC MP4 file."""
    with tempfile.TemporaryDirectory(prefix="storyverse-mp4-") as tmp:
        src = Path(tmp) / "input.webm"
        dst = Path(tmp) / "output.mp4"
        src.write_bytes(input_bytes)
        cmd = [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(src),
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(dst),
        ]
        subprocess.run(cmd, check=True, capture_output=True)
        return dst.read_bytes()


async def convert_webm_to_mp4(input_bytes: bytes) -> bytes:
    """Async wrapper for ffmpeg WebM -> MP4 transcoding."""
    return await asyncio.to_thread(_convert_webm_to_mp4_sync, input_bytes)
