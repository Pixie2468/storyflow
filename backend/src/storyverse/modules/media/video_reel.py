"""Synced animated GIF shot generator (FLUX.2 klein pose edits) and full-bleed ffmpeg MP4 renderer."""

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
from storyverse.modules.media.prompts import extract_spoken_beats_from_scene
from storyverse.modules.scripts.models import Episode
from storyverse.modules.stories.models import Story

logger = logging.getLogger(__name__)

VideoVisualStyle = Literal[
    "comic_explainer",
    "2d_cartoon",
    "2d_anime",
    "3d_animation",
    "real_person",
]
VideoAspectRatio = Literal["9:16", "16:9", "1:1"]

_GEN_DIMS: dict[str, tuple[int, int]] = {
    "9:16": (576, 1024),
    "16:9": (1024, 576),
    "1:1": (768, 768),
}

_RENDER_DIMS: dict[str, tuple[int, int]] = {
    "9:16": (720, 1280),
    "16:9": (1280, 720),
    "1:1": (720, 720),
}

_STYLE_DESC: dict[str, str] = {
    "comic_explainer": (
        "STRICTLY FLAT 2D VECTOR CARTOON ANIMATION (hand-drawn Bollywood 2D Flash/cartoon look). "
        "Cute rounded Indian characters, bold uniform black ink outlines, 100% flat solid-color fills — "
        "ZERO 3D rendering, ZERO CGI, ZERO soft shading, ZERO gradients, ZERO glossy skin, ZERO depth-of-field blur, "
        "ZERO anime, ZERO photorealism. Simple solid-color Indian clothing, uncluttered flat pastel Indian "
        "setting, centered framing, NO half-cropped edge characters, NO text, NO logos, NO signage, NO subtitles"
    ),
    "2d_cartoon": (
        "STRICTLY FLAT 2D BOLLYWOOD CARTOON ANIMATION with bold uniform black ink outlines, 100% flat solid-color "
        "fills, ZERO 3D shading, ZERO CGI, ZERO gradients, ZERO anime, ZERO photorealism. Cute expressive Indian "
        "characters, uncluttered flat pastel Indian background, centered framing, NO cropped edge characters, "
        "NO text, NO logos, NO signage"
    ),
    "2d_anime": (
        "Clean 2D cel-shaded anime film frame, crisp ink line art, flat 2D colors, uncluttered background, "
        "NO 3D CGI, NO photorealism, NO text, NO subtitles, NO watermarks"
    ),
    "3d_animation": (
        "FEATURE-FILM STYLIZED 3D ANIMATION (Pixar / DreamWorks / Blender Cycles 3D quality). "
        "Expressive appealing 3D characters with soft subsurface skin shading, crisp cloth folds, "
        "natural hair volume, volumetric rim lighting, soft global illumination, shallow depth of field, "
        "richly detailed uncluttered 3D environment, grounded contact shadows, centered balanced framing, "
        "NO flat 2D outlines, NO stick figures, NO anime line art, NO half-cropped edge characters, "
        "NO extra limbs, NO text, NO logos, NO signage, NO subtitles"
    ),
    "real_person": (
        "Natural live-action Indian TV frame, soft even daylight, uncluttered background, authentic colors, "
        "NO cartoon, NO 3D CGI, NO text, NO subtitles, NO watermarks"
    ),
}


def get_style_lead_tag(visual_style: str) -> str:
    """Short unambiguous style prefix placed at token #1 so NO truncation ever removes the style."""
    style = (visual_style or "3d_animation").strip().lower()
    if style == "3d_animation":
        return (
            "Feature-film stylized 3D animated short (Pixar/Blender 3D render, subsurface soft skin, "
            "warm volumetric rim lighting, global illumination, shallow depth of field, smooth natural motion)."
        )
    if style == "real_person":
        return "Natural live-action Indian TV footage (real people, soft daylight)."
    if style == "2d_anime":
        return "Clean 2D cel-shaded anime animation (flat 2D line art, NOT 3D)."
    return (
        "STRICTLY 2D flat vector cartoon animation (bold black outlines, flat solid colors, "
        "hand-drawn Indian Bollywood cartoon — NO 3D, NO CGI, NO photorealism, NO gradients, NO blur)."
    )


class _LLMShotMotion(BaseModel):
    shot_number: int = Field(ge=1)
    base_prompt: str = Field(min_length=15, max_length=500)
    pose_edit_2: str = Field(min_length=12, max_length=400)
    pose_edit_3: str = Field(default="", max_length=400)


class _LLMShotMotionPlan(BaseModel):
    shots: list[_LLMShotMotion] = Field(min_length=1, max_length=60)


def get_negative_prompt_for_style(visual_style: str) -> str:
    """Return style-accurate negative prompt so 3D mode is never blocked by 2D exclusions."""
    style = (visual_style or "3d_animation").strip().lower()
    common = (
        "cluttered background, cropped character, cut-off person, logos, signage, painted letters, "
        "worst quality, blurry, jittery, distorted, deformed, text, letters, subtitles, speech bubbles, watermark, logo"
    )
    if style == "3d_animation":
        return (
            "flat 2d, 2d cartoon, stick figure, line drawing, ink outline, anime, manga, "
            f"cel shading, sketch, comic panel, photorealistic real photo, extra fingers, extra limbs, {common}"
        )
    if style == "real_person":
        return f"cartoon, 2d drawing, anime, manga, cgi, plastic skin, {common}"
    if style == "2d_anime":
        return f"3d render, cgi, photorealistic, stick figure, {common}"
    return f"anime, manga, big shiny eyes, 3d render, cgi, photorealistic, realistic skin, glossy shading, {common}"


def get_generation_dims(aspect_ratio: str) -> tuple[int, int]:
    return _GEN_DIMS.get(aspect_ratio, _GEN_DIMS["9:16"])


def get_render_dims(aspect_ratio: str) -> tuple[int, int]:
    return _RENDER_DIMS.get(aspect_ratio, _RENDER_DIMS["9:16"])


def build_fallback_timeline(
    story: Story,
    episodes: list[Episode],
) -> list[dict[str, Any]]:
    """Build a proportional word-count timeline strictly from SPOKEN beats (never backgrounds)."""
    raw_beats: list[tuple[int, int, str, str, str]] = []
    for ep in sorted(episodes, key=lambda e: e.episode_number):
        for idx, sc in enumerate(ep.script_scenes or []):
            sc_num = int(sc.get("scene_number") or idx + 1)
            for anchor, speaker, spoken in extract_spoken_beats_from_scene(sc, dialogue_only=True):
                raw_beats.append((ep.episode_number, sc_num, anchor, speaker, spoken))

    # Legacy episodes with narration-only scenes (zero dialogue lines) still sync cleanly.
    if not raw_beats:
        for ep in sorted(episodes, key=lambda e: e.episode_number):
            for idx, sc in enumerate(ep.script_scenes or []):
                sc_num = int(sc.get("scene_number") or idx + 1)
                for anchor, speaker, spoken in extract_spoken_beats_from_scene(sc, dialogue_only=False):
                    raw_beats.append((ep.episode_number, sc_num, anchor, speaker, spoken))

    if not raw_beats:
        text = (story.synopsis or story.enhanced_prompt or story.user_prompt or story.title).strip()
        sentences = [s.strip() for s in text.replace("\n", " ").split(".") if s.strip()]
        for i, s in enumerate(sentences or [text]):
            raw_beats.append((1, i + 1, "narration", "NARRATOR", s))

    weights = [max(4, len(b[4].split())) for b in raw_beats]
    total_w = sum(weights)
    target_dur = (
        float(story.audio_duration_seconds)
        if story.audio_duration_seconds and story.audio_duration_seconds > 1.0
        else max(8.0, total_w / 2.5)
    )
    cursor = 0.0
    timeline: list[dict[str, Any]] = []
    for idx, ((ep_num, sc_num, anchor, speaker, text), w) in enumerate(zip(raw_beats, weights, strict=True)):
        dur = round((w / total_w) * target_dur, 3)
        end = round(target_dur if idx == len(raw_beats) - 1 else cursor + dur, 3)
        timeline.append(
            {
                "beat_index": idx,
                "episode_number": ep_num,
                "scene_number": sc_num,
                "anchor": anchor,
                "speaker": speaker,
                "text": text,
                "start_sec": round(cursor, 3),
                "end_sec": end,
                "duration_sec": round(max(0.5, end - cursor), 3),
            }
        )
        cursor = end
    return timeline


FREE_PLAN_MAX_VIDEO_SECONDS = 3600.0
FREE_PLAN_MAX_SHOTS = 60


def filter_timeline_for_free_plan(
    timeline: list[dict[str, Any]],
    *,
    max_duration_seconds: float = FREE_PLAN_MAX_VIDEO_SECONDS,
    episode_number: int | None = None,
) -> tuple[list[dict[str, Any]], float, bool]:
    """Slice exact timeline to one episode (no artificial Free Plan time cap by default).

    Returns `(sliced_timeline, total_duration_seconds, was_capped)`.
    """
    ordered = sorted(timeline, key=lambda b: float(b.get("start_sec") or 0.0))
    if episode_number is not None:
        ep_beats = [b for b in ordered if int(b.get("episode_number") or 1) == episode_number]
        if ep_beats:
            base_offset = float(ep_beats[0].get("start_sec") or 0.0)
            ordered = [
                {
                    **b,
                    "start_sec": round(max(0.0, float(b.get("start_sec") or 0.0) - base_offset), 3),
                    "end_sec": round(max(0.1, float(b.get("end_sec") or 0.0) - base_offset), 3),
                }
                for b in ep_beats
            ]

    if not ordered:
        return [], 0.0, False

    raw_end = float(ordered[-1].get("end_sec") or 0.0)
    was_capped = raw_end > max_duration_seconds + 0.5
    if not was_capped:
        return ordered, round(raw_end, 3), False

    sliced: list[dict[str, Any]] = []
    for b in ordered:
        b_start = float(b.get("start_sec") or 0.0)
        b_end = float(b.get("end_sec") or 0.0)
        if b_start >= max_duration_seconds:
            break
        clamped_end = min(b_end, max_duration_seconds)
        sliced.append(
            {
                **b,
                "end_sec": round(clamped_end, 3),
                "duration_sec": round(max(0.2, clamped_end - b_start), 3),
            }
        )
    if not sliced:
        sliced = [ordered[0]]
    return sliced, round(min(raw_end, max_duration_seconds), 3), True


def group_timeline_into_shots(
    timeline: list[dict[str, Any]],
    *,
    target_shot_seconds: float = 4.5,
    max_shots: int = FREE_PLAN_MAX_SHOTS,
    total_audio_duration: float | None = None,
) -> list[dict[str, Any]]:
    """Group exact spoken beats into continuous, non-repeating ~3.5–6s GIF shots.

    Instead of stretching 4–8 GIFs across a long story, calculates enough unique shots
    so once one shot finishes, a brand-new shot takes over immediately.
    """
    if not timeline:
        return []
    ordered = sorted(timeline, key=lambda b: float(b.get("start_sec") or 0.0))
    total_dur = float(total_audio_duration or ordered[-1].get("end_sec") or 10.0)
    safe_target = max(2.5, min(12.0, float(target_shot_seconds)))
    clamped_max = max(2, min(FREE_PLAN_MAX_SHOTS, max_shots))

    # Build contiguous shot windows strictly following beat boundaries until each shot
    # reaches target_shot_seconds (splitting very long narration beats automatically!).
    expanded_beats: list[dict[str, Any]] = []
    for beat in ordered:
        b_start = float(beat.get("start_sec") or 0.0)
        b_end = float(beat.get("end_sec") or b_start + 1.0)
        b_dur = max(0.3, b_end - b_start)
        if b_dur <= safe_target * 1.45:
            expanded_beats.append(beat)
            continue
        # Split long paragraph narration into sub-beats so a fresh GIF arrives on pace.
        splits = max(2, min(6, round(b_dur / safe_target)))
        words = str(beat.get("text") or "").split()
        step_dur = b_dur / splits
        for i in range(splits):
            w0 = int((i * len(words)) / splits)
            w1 = int(((i + 1) * len(words)) / splits)
            sub_text = " ".join(words[w0:w1]).strip() or str(beat.get("text") or "").strip()
            s0 = b_start + i * step_dur
            s1 = b_end if i == splits - 1 else b_start + (i + 1) * step_dur
            expanded_beats.append(
                {
                    **beat,
                    "text": sub_text,
                    "start_sec": round(s0, 3),
                    "end_sec": round(s1, 3),
                    "duration_sec": round(max(0.5, s1 - s0), 3),
                }
            )

    # Group tiny consecutive beats until reaching target_shot_seconds
    buckets: list[list[dict[str, Any]]] = []
    current: list[dict[str, Any]] = []
    for beat in expanded_beats:
        if not current:
            current = [beat]
            continue
        cur_start = float(current[0].get("start_sec") or 0.0)
        beat_end = float(beat.get("end_sec") or cur_start)
        if (beat_end - cur_start) <= safe_target * 1.25 and (
            int(beat.get("scene_number") or 1) == int(current[0].get("scene_number") or 1)
        ):
            current.append(beat)
        else:
            buckets.append(current)
            current = [beat]
    if current:
        buckets.append(current)

    # If still above clamped_max, merge evenly into exactly clamped_max buckets.
    if len(buckets) > clamped_max:
        flat = [b for grp in buckets for b in grp]
        merged_buckets: list[list[dict[str, Any]]] = [[] for _ in range(clamped_max)]
        for idx, beat in enumerate(flat):
            merged_buckets[min(clamped_max - 1, int((idx * clamped_max) / len(flat)))].append(beat)
        buckets = [g for g in merged_buckets if g]

    shots: list[dict[str, Any]] = []
    for s_idx, group in enumerate(buckets):
        start_sec = 0.0 if s_idx == 0 else float(group[0]["start_sec"])
        if s_idx == len(buckets) - 1:
            end_sec = max(total_dur, float(group[-1]["end_sec"]))
        else:
            next_start = float(buckets[s_idx + 1][0]["start_sec"])
            end_sec = max(start_sec + 1.0, next_start)

        combined_text = " ".join(str(b.get("text") or "").strip() for b in group).strip()
        speakers = [str(b.get("speaker") or "NARRATOR").strip() for b in group]
        primary_speaker = speakers[0] if speakers else "NARRATOR"
        scene_num = int(group[0].get("scene_number") or 1)
        ep_num = int(group[0].get("episode_number") or 1)

        shots.append(
            {
                "shot_number": s_idx + 1,
                "episode_number": ep_num,
                "scene_number": scene_num,
                "start_sec": round(start_sec, 3),
                "end_sec": round(end_sec, 3),
                "duration_sec": round(max(1.0, end_sec - start_sec), 3),
                "speaker": primary_speaker,
                "caption": combined_text[:240],
                "beat_indices": [int(b.get("beat_index") or 0) for b in group],
                "gif_url": None,
                "base_prompt": "",
                "pose_edits": [],
            }
        )
    return shots


async def plan_shot_motion_prompts(
    *,
    story: Story,
    shots: list[dict[str, Any]],
    characters: list[Character],
    visual_style: VideoVisualStyle,
    poses_per_shot: int,
    llm: LLMProvider | None,
    episodes: list[Episode] | None = None,
) -> list[dict[str, Any]]:
    """Populate `base_prompt` + consistent-character motion prompts synced with scene visuals."""
    style_desc = _STYLE_DESC.get(visual_style, _STYLE_DESC["3d_animation"])
    char_hint = ", ".join(
        f"{c.name} ({(c.description or '').strip()[:110]})" if c.description else c.name
        for c in characters[:4]
    )

    # Map (episode_number, scene_number) -> rich visual description (kept OUT of voice TTS!).
    visual_by_scene: dict[tuple[int, int], str] = {}
    for ep in episodes or []:
        for idx, sc in enumerate(ep.script_scenes or []):
            sc_num = int(sc.get("scene_number") or idx + 1)
            vis_parts: list[str] = []
            if sc.get("visual_summary"):
                vis_parts.append(str(sc["visual_summary"]).strip())
            if sc.get("slugline"):
                vis_parts.append(str(sc["slugline"]).strip())
            if sc.get("action_opening"):
                vis_parts.append(str(sc["action_opening"]).strip()[:180])
            if sc.get("action_closing"):
                vis_parts.append(str(sc["action_closing"]).strip()[:140])
            if vis_parts:
                visual_by_scene[(ep.episode_number, sc_num)] = " ".join(vis_parts)[:360]

    # Default heuristic pose/motion prompts (STYLE FIRST so truncation NEVER drops 2D/3D!)
    lead_tag = get_style_lead_tag(visual_style)
    short_char_hint = ", ".join(
        f"{c.name} ({(c.description or '').strip()[:70]})" if c.description else c.name
        for c in characters[:3]
    )
    for shot in shots:
        ep_num = int(shot.get("episode_number") or 1)
        sc_num = int(shot.get("scene_number") or 1)
        vis_ctx = visual_by_scene.get((ep_num, sc_num), "")
        speaker = str(shot.get("speaker") or "").strip()
        spoken = str(shot.get("caption") or "").strip()
        who = f"{speaker} " if speaker and speaker.upper() not in {"NARRATOR", "VOICEOVER", "VO"} else ""
        scene_desc = (
            f"{vis_ctx[:200]} {who}reacts naturally while speaking.".strip()
            if vis_ctx
            else f"{who}expresses: {spoken[:160]}".strip()
        )
        char_clause = f" Cast: {short_char_hint[:180]}." if short_char_hint else ""
        shot["visual_context"] = vis_ctx
        shot["base_prompt"] = f"{lead_tag} {scene_desc}{char_clause}"
        edit2 = (
            "Same exact character, outfit, colors, background, and art style. "
            "ONE simple smooth motion: natural hand gesture and facial expression shift."
        )
        edit3 = (
            "Same exact character, outfit, colors, background, and art style. "
            "Steady framing showing a clear warm emotional reaction."
        )
        shot["pose_edits"] = [edit2] if poses_per_shot <= 2 else [edit2, edit3]

    if llm is None or not settings.ai_model.strip():
        return shots

    shot_listing = "\n".join(
        f"Shot {s['shot_number']} ({s['duration_sec']:.1f}s, speaker={s['speaker']}): "
        f"SPOKEN=\"{s['caption']}\" | VISUAL_CONTEXT=\"{str(s.get('visual_context') or '')[:200]}\""
        for s in shots
    )
    is_2d = visual_style in {"comic_explainer", "2d_cartoon", "2d_anime"}
    forbidden_words = (
        "cinematic, photorealistic, realistic, depth of field, 3D, CGI, glossy, volumetric, Pixar, Unreal"
        if is_2d
        else "flat 2D, stick figure, ink outline, sketch, comic panel, cel-shaded, vector"
    )
    director_role = (
        "You are a 3D animated film director (Pixar/Blender pipeline) for Agnes / ZSky / Kaggle GPU video models. "
        "Write crisp, concrete 3D shot prompts (max 42 words per `base_prompt`) specifying: "
        "(1) camera framing (wide shot / medium shot / close-up / over-the-shoulder), "
        "(2) centered character name + locked outfit colors + ONE clear physical pose & facial emotion, "
        "(3) detailed 3D setting + lighting (warm golden hour / moody night rim light / soft indoor key light), "
        "(4) smooth cinematic camera movement (gentle push-in / tracking pan / subtle dolly).\n"
        if not is_2d
        else "You are a Bollywood-style Indian animation shot director. Write SHORT, CRYSTAL-CLEAR, CONCRETE "
        "visual prompts (max 35 words per `base_prompt`) that video models execute accurately.\n"
    )
    messages = [
        LLMMessage(
            role="system",
            content=(
                director_role
                + f"- Mandatory visual style: {lead_tag}\n"
                + f"- NEVER use these words in ANY prompt: {forbidden_words}.\n"
                + "- Vary camera framing across consecutive shots so the video feels like a real movie.\n"
                + "- NEVER write abstract thoughts, dialogue quotes inside visual prompt, text, logos, signs, or cropped edge people.\n"
                + "- Keep `pose_edit_2` under 20 words starting with 'Same exact character, outfit, and style. ' with ONE simple motion.\n"
                + f"- Locked cast sheet: {short_char_hint or story.title}."
            ),
        ),
        LLMMessage(
            role="user",
            content=f"Story: {story.title} ({story.genre.value})\n\nShots:\n{shot_listing}",
        ),
    ]

    try:
        plan = await llm.generate_structured(
            messages,
            response_model=_LLMShotMotionPlan,
            temperature=0.35,
        )
        by_num = {item.shot_number: item for item in plan.shots}
        for shot in shots:
            m = by_num.get(int(shot["shot_number"]))
            if m is None:
                continue
            action_text = m.base_prompt.strip().rstrip(".")
            # Strip stray "cinematic" / "photorealistic" words when user locked 2D!
            if is_2d:
                for bad in ("cinematic", "photorealistic", "hyperrealistic", "3d render", "3D", "CGI", "depth of field"):
                    action_text = action_text.replace(bad, "").replace(bad.lower(), "")
                action_text = " ".join(action_text.split())
            shot["base_prompt"] = f"{lead_tag} {action_text}."
            edits = [m.pose_edit_2.strip()]
            if poses_per_shot >= 3 and m.pose_edit_3.strip():
                edits.append(m.pose_edit_3.strip())
            shot["pose_edits"] = edits
    except Exception as exc:
        logger.warning("LLM shot motion planning failed (%s); using heuristic motion prompts.", exc)

    return shots


def _stitch_frames_to_gif_sync(
    frame_bytes_list: list[bytes],
    *,
    width: int,
    height: int,
    total_duration_sec: float = 4.5,
    crossfade_sec: float = 0.35,
) -> bytes:
    """Stitch 2-3 consistent poses into a forward-flowing GIF matched to the shot duration.

    Spans `pose_0 -> xfade -> pose_1 [-> xfade -> pose_2]` cleanly across the FULL shot
    duration so the visual progresses forward once and hands off directly to the next
    unique shot (NO repetitive looping back to pose_0!).
    """
    if not frame_bytes_list:
        raise ValueError("No pose frames provided for GIF generation.")

    safe_total = max(1.6, min(10.0, float(total_duration_sec)))
    with tempfile.TemporaryDirectory(prefix="storyverse-gif-") as tmp:
        tmp_dir = Path(tmp)
        paths: list[Path] = []
        for idx, raw in enumerate(frame_bytes_list):
            p = tmp_dir / f"pose_{idx:02d}.jpg"
            p.write_bytes(raw)
            paths.append(p)
        out_gif = tmp_dir / "shot.gif"

        # If only 1 frame succeeded, add a smooth zoompan spanning the full shot duration.
        if len(paths) == 1:
            total_frames = max(16, int(round(safe_total * 10)))
            cmd = [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-i", str(paths[0]),
                "-vf",
                (
                    f"scale={width * 2}:{height * 2}:force_original_aspect_ratio=increase,"
                    f"crop={width * 2}:{height * 2},"
                    f"zoompan=z='min(zoom+0.0018,1.14)':d={total_frames}:s={width}x{height}:fps=10,"
                    "split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer"
                ),
                "-loop", "0",
                str(out_gif),
            ]
            subprocess.run(cmd, check=True, capture_output=True)
            return out_gif.read_bytes()

        # Forward-only chain: pose_0 -> pose_1 [-> pose_2] sized to EXACTLY safe_total seconds!
        n_poses = len(paths)
        fade = min(crossfade_sec, safe_total / (n_poses * 2.5))
        seg_dur = round((safe_total + fade * (n_poses - 1)) / n_poses, 3)
        inputs: list[str] = []
        for p in paths:
            inputs.extend(["-loop", "1", "-t", str(seg_dur), "-i", str(p)])

        filter_parts: list[str] = []
        for i in range(n_poses):
            filter_parts.append(
                f"[{i}:v]scale={width}:{height}:force_original_aspect_ratio=increase,"
                f"crop={width}:{height},fps=10,format=yuv420p,setsar=1[v{i}]"
            )

        prev = "v0"
        step_offset = max(0.35, seg_dur - fade)
        for i in range(1, n_poses):
            out_lbl = f"x{i}"
            offset = round(i * step_offset, 3)
            filter_parts.append(
                f"[{prev}][v{i}]xfade=transition=fade:duration={round(fade, 3)}:offset={offset}[{out_lbl}]"
            )
            prev = out_lbl

        filter_parts.append(
            f"[{prev}]split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];"
            "[s1][p]paletteuse=dither=bayer:bayer_scale=3[out]"
        )

        cmd = [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            *inputs,
            "-filter_complex", ";".join(filter_parts),
            "-map", "[out]",
            "-loop", "0",
            str(out_gif),
        ]
        subprocess.run(cmd, check=True, capture_output=True)
        return out_gif.read_bytes()


async def stitch_frames_to_gif(
    frame_bytes_list: list[bytes],
    *,
    width: int,
    height: int,
    total_duration_sec: float = 4.5,
) -> bytes:
    """Async wrapper for ffmpeg forward-flowing multi-pose GIF stitching."""
    return await asyncio.to_thread(
        _stitch_frames_to_gif_sync,
        frame_bytes_list,
        width=width,
        height=height,
        total_duration_sec=total_duration_sec,
    )


def _format_ass_time(seconds: float) -> str:
    safe = max(0.0, seconds)
    hrs = int(safe // 3600)
    mins = int((safe % 3600) // 60)
    secs = int(safe % 60)
    cs = int(round((safe - int(safe)) * 100))
    if cs >= 100:
        secs += 1
        cs = 0
    return f"{hrs}:{mins:02d}:{secs:02d}.{cs:02d}"


def pick_ass_font(text: str) -> str:
    """Select a Noto font matching the script so Hindi/Gujarati never render as tofu boxes."""
    if any("\u0a80" <= ch <= "\u0aff" for ch in text):
        return "Noto Sans Gujarati"
    if any("\u0900" <= ch <= "\u097f" for ch in text):
        return "Noto Sans Devanagari"
    return "Noto Sans"


def build_ass_subtitles(
    timeline: list[dict[str, Any]],
    *,
    width: int,
    height: int,
) -> str:
    """Build clean movie-style ASS subtitles timed to the exact millisecond from audio_timeline."""
    font_size = 34 if height >= 1000 else 28
    margin_v = 72 if height >= 1000 else 38
    combined = " ".join(str(b.get("text") or "") for b in timeline)
    font_name = pick_ass_font(combined)
    header = (
        "[Script Info]\n"
        "ScriptType: v4.00+\n"
        f"PlayResX: {width}\n"
        f"PlayResY: {height}\n"
        "WrapStyle: 0\n\n"
        "[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, "
        "BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, "
        "BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: MovieSub,{font_name},{font_size},&H00FFFFFF,&H000000FF,&H00121212,&H90000000,"
        f"-1,0,0,0,100,100,0,0,3,2,0,2,42,42,{margin_v},1\n\n"
        "[Events]\n"
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )
    lines: list[str] = []
    for beat in timeline:
        text = str(beat.get("text") or "").strip().replace("\n", " ")
        if not text:
            continue
        start = _format_ass_time(float(beat.get("start_sec") or 0.0))
        end = _format_ass_time(float(beat.get("end_sec") or 1.0))
        speaker = str(beat.get("speaker") or "").strip().upper()
        # Keep dialogue lines concise and readable; escape ASS braces
        safe_text = text.replace("{", "(").replace("}", ")")
        prefix = f"{{\\c&H005BC8F5&}}{speaker}:{{\\c&H00FFFFFF&}} " if speaker and speaker != "NARRATOR" else ""
        lines.append(f"Dialogue: 0,{start},{end},MovieSub,,0,0,0,,{prefix}{safe_text}")
    return header + "\n".join(lines) + "\n"


def _has_audio_stream(path: Path) -> bool:
    proc = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-select_streams", "a:0",
            "-show_entries", "stream=codec_type",
            "-of", "csv=p=0",
            str(path),
        ],
        capture_output=True,
        text=True,
    )
    return proc.returncode == 0 and bool(proc.stdout.strip())


def _probe_duration(path: Path) -> float | None:
    proc = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "csv=p=0",
            str(path),
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        return None
    try:
        val = float(proc.stdout.strip())
        return val if val > 0.1 else None
    except ValueError:
        return None


def _render_full_mp4_sync(
    *,
    shot_clips: list[tuple[bytes, float, str]],  # (bytes, duration_sec, ext "mp4"|"gif")
    audio_bytes: bytes | None,
    timeline: list[dict[str, Any]],
    width: int,
    height: int,
    include_subtitles: bool,
    audio_start_sec: float = 0.0,
    clip_meta: list[dict[str, str]] | None = None,
) -> bytes:
    """Assemble AI MP4 clips (or GIF shots) + exact ASS subtitles + audio -> H.264 MP4.

    Preserves native lip-synced audio when EVERY clip is an MP4 with its own audio stream
    (e.g. MiniMax H3 / ZSky), and resets PTS to 0.000s via concat filter for zero voice lag.
    """
    with tempfile.TemporaryDirectory(prefix="storyverse-render-") as tmp:
        tmp_dir = Path(tmp)
        raw_entries: list[tuple[Path, float, str, bool, float]] = []
        all_have_native_audio = bool(shot_clips)

        for idx, (clip_bytes, dur, ext) in enumerate(shot_clips):
            clean_ext = "mp4" if ext.lower().lstrip(".") == "mp4" else "gif"
            in_path = tmp_dir / f"shot_{idx:02d}.{clean_ext}"
            in_path.write_bytes(clip_bytes)
            has_aud = (clean_ext == "mp4") and _has_audio_stream(in_path)
            if not has_aud:
                all_have_native_audio = False
            safe_dur = max(0.8, round(dur, 3))
            actual_dur = _probe_duration(in_path) or safe_dur
            raw_entries.append((in_path, safe_dur, clean_ext, has_aud, actual_dur if has_aud else safe_dur))

        vf_norm = (
            f"scale={width}:{height}:force_original_aspect_ratio=increase,"
            f"crop={width}:{height},fps=24,format=yuv420p,setsar=1,setpts=PTS-STARTPTS"
        )
        af_norm = "aresample=async=1:first_pts=0,asetpts=PTS-STARTPTS"

        segment_paths: list[Path] = []
        clip_spans: list[dict[str, Any]] = []
        cursor = 0.0
        for idx, (in_path, safe_dur, _clean_ext, has_aud, actual_dur) in enumerate(raw_entries):
            seg_path = tmp_dir / f"seg_{idx:02d}.mp4"
            use_dur = actual_dur if all_have_native_audio else safe_dur
            if has_aud and all_have_native_audio:
                cmd = [
                    "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                    "-fflags", "+genpts",
                    "-i", str(in_path),
                    "-vf", vf_norm,
                    "-af", af_norm,
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-vsync", "cfr",
                    "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
                    "-shortest",
                    str(seg_path),
                ]
            else:
                cmd = [
                    "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                    "-stream_loop", "-1",
                    "-i", str(in_path),
                    "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                    "-t", str(round(use_dur, 3)),
                    "-map", "0:v:0", "-map", "1:a:0",
                    "-vf", vf_norm,
                    "-af", af_norm,
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-vsync", "cfr",
                    "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
                    str(seg_path),
                ]
            subprocess.run(cmd, check=True, capture_output=True)
            seg_dur = _probe_duration(seg_path) or use_dur
            meta = clip_meta[idx] if clip_meta and idx < len(clip_meta) else {}
            clip_spans.append({
                "start_sec": cursor,
                "end_sec": cursor + seg_dur,
                "speaker": str(meta.get("speaker") or ""),
                "text": str(meta.get("caption") or ""),
            })
            cursor += seg_dur
            segment_paths.append(seg_path)

        total_video_dur = cursor
        filter_inputs: list[str] = []
        concat_refs: list[str] = []
        for idx, p in enumerate(segment_paths):
            filter_inputs.extend(["-i", str(p)])
            concat_refs.append(f"[{idx}:v:0][{idx}:a:0]")
        filter_complex = (
            f"{''.join(concat_refs)}concat=n={len(segment_paths)}:v=1:a=1[outv][outa];"
            "[outv]setpts=PTS-STARTPTS[v];"
            "[outa]aresample=async=1:first_pts=0,asetpts=PTS-STARTPTS[a]"
        )

        merged_video = tmp_dir / "merged.mp4"
        subprocess.run(
            [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                *filter_inputs,
                "-filter_complex", filter_complex,
                "-map", "[v]", "-map", "[a]",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-vsync", "cfr",
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
                str(merged_video),
            ],
            check=True,
            capture_output=True,
        )

        final_mp4 = tmp_dir / "final.mp4"
        inputs = ["-i", str(merged_video)]
        audio_map: list[str] = ["-c:a", "copy"]
        if not all_have_native_audio and audio_bytes:
            audio_path = tmp_dir / "audio.mp3"
            audio_path.write_bytes(audio_bytes)
            if audio_start_sec > 0.05:
                inputs.extend(["-ss", str(round(audio_start_sec, 3))])
            inputs.extend(["-t", str(round(total_video_dur, 3)), "-i", str(audio_path)])
            audio_map = [
                "-map", "0:v:0", "-map", "1:a:0",
                "-af", af_norm,
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
                "-shortest",
            ]

        sub_timeline = (
            clip_spans
            if all_have_native_audio and any(sp["text"].strip() for sp in clip_spans)
            else timeline
        )
        vf_args: list[str] = []
        vcodec_args = ["-c:v", "copy"]
        if include_subtitles and sub_timeline:
            ass_path = tmp_dir / "subs.ass"
            ass_path.write_text(build_ass_subtitles(sub_timeline, width=width, height=height), encoding="utf-8")
            vf_args = ["-vf", f"ass={ass_path.as_posix()},setpts=PTS-STARTPTS"]
            vcodec_args = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p"]

        cmd = [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            *inputs,
            *vf_args,
            *vcodec_args,
            *audio_map,
            "-movflags", "+faststart",
            str(final_mp4),
        ]
        subprocess.run(cmd, check=True, capture_output=True)
        return final_mp4.read_bytes()


async def render_full_mp4(
    *,
    shot_gifs: list[tuple[bytes, float]] | None = None,
    shot_clips: list[tuple[bytes, float, str]] | None = None,
    audio_bytes: bytes | None,
    timeline: list[dict[str, Any]],
    aspect_ratio: VideoAspectRatio,
    include_subtitles: bool = True,
    audio_start_sec: float = 0.0,
    clip_meta: list[dict[str, str]] | None = None,
) -> bytes:
    """Async wrapper for full-bleed synced MP4 rendering (supports MP4 clips and GIFs)."""
    normalized: list[tuple[bytes, float, str]] = (
        list(shot_clips)
        if shot_clips is not None
        else [(b, d, "gif") for b, d in (shot_gifs or [])]
    )
    width, height = get_render_dims(aspect_ratio)
    return await asyncio.to_thread(
        _render_full_mp4_sync,
        shot_clips=normalized,
        audio_bytes=audio_bytes,
        timeline=timeline,
        width=width,
        height=height,
        include_subtitles=include_subtitles,
        audio_start_sec=audio_start_sec,
        clip_meta=clip_meta,
    )
