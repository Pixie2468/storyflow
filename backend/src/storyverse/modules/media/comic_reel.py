"""Free-tier ($0) Hybrid Comic Reel planner and ffmpeg WebM->MP4 converter."""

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

ComicVisualStyle = Literal["comic_explainer", "2d_animation", "3d_animation", "real_person"]
ComicEffect = Literal["stamp_slam", "dust_puff", "sparkles", "shake", "dizzy", "pan_zoom"]
ComicCamera = Literal["zoom_in", "zoom_out", "pan_left", "pan_right"]

_REEL_STYLE_GUIDES: dict[str, str] = {
    "comic_explainer": (
        "clean minimalist 2D webcomic panel illustration, charming expressive stick-figure cartoon "
        "characters with rounded heads and simple limbs, crisp dark ink outlines, soft warm pastel "
        "backgrounds, clear visual storytelling, flat editorial colors, NO text, NO letters, "
        "NO speech bubbles, NO captions, NO watermarks"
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
    panel_number: int = Field(ge=1, le=12)
    scene_number: int = Field(default=1, ge=1)
    visual_description: str = Field(min_length=12, max_length=500)
    caption: str = Field(min_length=3, max_length=180)
    speaker: str = Field(default="NARRATOR", max_length=80)
    stamp_text: str | None = Field(default=None, max_length=48)
    effect: ComicEffect = "pan_zoom"
    camera: ComicCamera = "zoom_in"
    weight: float = Field(default=1.0, ge=0.5, le=3.0)


class _LLMComicReelPlan(BaseModel):
    hook_banner: str = Field(min_length=3, max_length=90)
    punchline_banner: str = Field(min_length=3, max_length=90)
    panels: list[_LLMComicPanel] = Field(min_length=2, max_length=8)


def _format_panel_prompt(
    visual_description: str,
    *,
    visual_style: str,
    genre: str,
    character_hint: str,
) -> str:
    guide = _REEL_STYLE_GUIDES.get(visual_style, _REEL_STYLE_GUIDES["comic_explainer"])
    char_clause = f" Consistent recurring characters: {character_hint}." if character_hint else ""
    return (
        f"{visual_description.strip().rstrip('.')}.{char_clause} "
        f"Genre mood: {genre}. Style: {guide}."
    )


def _build_heuristic_panels(
    story: Story,
    episodes: list[Episode],
    characters: list[Character],
    *,
    panel_count: int,
    visual_style: str,
) -> dict[str, Any]:
    """Deterministic zero-latency comic reel blueprint used as fallback or without LLM."""
    char_hint = ", ".join(
        f"{c.name} ({(c.description or '').strip()[:70]})" if c.description else c.name
        for c in characters[:3]
    )

    beats: list[tuple[int, str, str, str]] = []  # (scene_num, speaker, caption, visual)
    for ep in sorted(episodes, key=lambda e: e.episode_number):
        for sc in ep.script_scenes or []:
            sc_num = int(sc.get("scene_number") or 1)
            opening = str(sc.get("action_opening") or "").strip()
            slug = str(sc.get("slugline") or "").strip()
            if opening:
                beats.append((sc_num, "NARRATOR", opening[:150], f"{slug}. {opening}"))
            dialogue = sc.get("dialogue") or []
            if dialogue and isinstance(dialogue[0], dict):
                dl = dialogue[0]
                sp = str(dl.get("speaker") or "NARRATOR").strip()
                ln = str(dl.get("line") or "").strip()
                if ln:
                    beats.append((sc_num, sp, ln[:150], f"{sp} speaking expressively in {slug}: {ln}"))
            closing = str(sc.get("action_closing") or "").strip()
            if closing:
                beats.append((sc_num, "NARRATOR", closing[:150], f"Dramatic moment: {closing}"))

    if not beats:
        premise = (story.synopsis or story.enhanced_prompt or story.user_prompt or story.title).strip()
        chunks = [p.strip() for p in premise.replace("\n", " ").split(".") if p.strip()]
        if not chunks:
            chunks = [premise]
        for idx, chunk in enumerate(chunks[:panel_count]):
            beats.append((idx + 1, "NARRATOR", chunk[:150], chunk))

    # Evenly sample up to panel_count beats
    target = max(2, min(panel_count, 8))
    if len(beats) >= target:
        step = (len(beats) - 1) / max(1, target - 1)
        picked = [beats[round(i * step)] for i in range(target)]
    else:
        picked = list(beats)
        while len(picked) < target:
            last = picked[-1]
            picked.append((last[0], last[1], last[2], f"Close-up reaction of {last[3]}"))

    panels: list[dict[str, Any]] = []
    for idx, (sc_num, speaker, caption, visual) in enumerate(picked):
        is_conflict = idx == 1 or any(
            w in caption.lower() for w in ("don't", "never", "mistake", "wrong", "fall", "crash", "stop", "cut", "pillar", "trap")
        )
        is_ending = idx == len(picked) - 1
        effect: ComicEffect = (
            "stamp_slam"
            if is_conflict
            else ("sparkles" if is_ending else _DEFAULT_EFFECTS[idx % len(_DEFAULT_EFFECTS)])
        )
        stamp_text = (
            "WATCH OUT!" if is_conflict and "cut" in caption.lower()
            else ("BIG MISTAKE!" if is_conflict else None)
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
                "effect": effect,
                "camera": _DEFAULT_CAMERAS[idx % len(_DEFAULT_CAMERAS)],
                "weight": 1.0,
                "duration_seconds": 4.0,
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
        "panels": panels,
    }


def apply_panel_timings(
    plan: dict[str, Any],
    *,
    total_duration_seconds: float | None,
) -> dict[str, Any]:
    """Scale panel durations so the animated reel matches the generated voice MP3 length."""
    panels = plan.get("panels") or []
    if not panels:
        return plan

    if total_duration_seconds and total_duration_seconds > 2.0:
        total_weight = sum(max(0.5, float(p.get("weight") or 1.0)) for p in panels)
        for p in panels:
            w = max(0.5, float(p.get("weight") or 1.0))
            p["duration_seconds"] = round(max(1.8, (w / total_weight) * total_duration_seconds), 2)
    else:
        for p in panels:
            words = len(str(p.get("caption") or "").split())
            p["duration_seconds"] = round(max(3.0, min(8.0, (words / 2.6) + 1.5)), 2)

    plan["total_duration_seconds"] = round(sum(float(p["duration_seconds"]) for p in panels), 2)
    return plan


async def plan_comic_reel(
    story: Story,
    episodes: list[Episode],
    characters: list[Character],
    *,
    llm: LLMProvider | None,
    panel_count: int = 4,
    visual_style: ComicVisualStyle = "comic_explainer",
    layout: Literal["split_2panel", "single"] = "split_2panel",
    hook_override: str | None = None,
) -> dict[str, Any]:
    """Generate a structured comic reel storyboard blueprint (LLM + heuristic fallback)."""
    clamped_count = max(2, min(8, panel_count))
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

    char_hint = ", ".join(
        f"{c.name} ({(c.description or '').strip()[:70]})" if c.description else c.name
        for c in characters[:3]
    )

    if llm is not None and settings.ai_model.strip():
        script_summary_parts: list[str] = []
        for ep in sorted(episodes, key=lambda e: e.episode_number):
            if not ep.script_scenes:
                continue
            script_summary_parts.append(f"EPISODE {ep.episode_number}: {ep.title or ''}")
            for sc in ep.script_scenes[:6]:
                lines = " | ".join(
                    f"{d.get('speaker')}: {str(d.get('line') or '')[:90]}"
                    for d in (sc.get("dialogue") or [])[:4]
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

        messages = [
            LLMMessage(
                role="system",
                content=(
                    f"You are a viral comic-reel storyboard director. Turn the story into EXACTLY "
                    f"{clamped_count} crisp sequential visual panels designed for a short-form "
                    "comic explainer video with animated banner & stamp overlays.\n"
                    "Rules:\n"
                    "- `hook_banner`: short punchy uppercase scroll headline (4-9 words, same language as story).\n"
                    "- `punchline_banner`: short punchy closing banner / twist takeaway (3-7 words).\n"
                    "- Each panel's `visual_description` must describe clear character pose, facial expression, "
                    "action, props, and pastel background — NEVER include text, letters, or speech bubbles inside the image description.\n"
                    "- Keep recurring characters visually consistent across every panel.\n"
                    "- Set `stamp_text` (short 2-4 words like 'BIG MISTAKE!' or 'PLOT TWIST!') on only 1-2 key conflict panels.\n"
                    "- Pick varied `effect` ('stamp_slam', 'dust_puff', 'sparkles', 'shake', 'dizzy', 'pan_zoom') "
                    "and `camera` ('zoom_in', 'zoom_out', 'pan_left', 'pan_right')."
                ),
            ),
            LLMMessage(
                role="user",
                content=(
                    f"Title: {story.title}\nGenre: {story.genre.value}\nLanguage: {story.language}\n"
                    f"Characters: {char_hint or 'Create 1-2 clear recurring characters'}\n\n"
                    f"Story:\n{source_text[:3500]}"
                ),
            ),
        ]

        try:
            generated = await llm.generate_structured(
                messages,
                response_model=_LLMComicReelPlan,
                temperature=0.5,
            )
            panels: list[dict[str, Any]] = []
            for idx, p in enumerate(generated.panels[:clamped_count]):
                panels.append(
                    {
                        "panel_number": idx + 1,
                        "scene_number": p.scene_number,
                        "image_prompt": _format_panel_prompt(
                            p.visual_description,
                            visual_style=visual_style,
                            genre=story.genre.value,
                            character_hint=char_hint,
                        ),
                        "image_url": None,
                        "caption": p.caption.strip(),
                        "speaker": p.speaker.strip() or "NARRATOR",
                        "stamp_text": p.stamp_text.strip() if p.stamp_text else None,
                        "effect": p.effect,
                        "camera": p.camera,
                        "weight": p.weight,
                        "duration_seconds": 4.0,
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
                "panels": panels,
            }
        except Exception as exc:
            logger.warning("LLM comic reel planning failed (%s); using heuristic blueprint.", exc)

    return apply_panel_timings(
        base_plan,
        total_duration_seconds=story.audio_duration_seconds,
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
