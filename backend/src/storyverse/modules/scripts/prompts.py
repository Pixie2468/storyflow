"""Prompt templates for Script Studio outline, multi-call scene drafting, and continuity."""

from __future__ import annotations

import json
from typing import Any

from storyverse.integrations.llm.base import LLMMessage
from storyverse.modules.scripts.pacing import (
    EpisodePacingPlan,
    SceneBudget,
    count_action_words,
    count_dialogue_words,
    estimate_scene_duration_seconds,
)
from storyverse.modules.scripts.schemas import SceneBeat, ScriptScene
from storyverse.modules.stories.models import Story


def _outline_snapshot(story: Story, episode_plan: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "title": story.title,
        "genre": story.genre.value,
        "format": story.format.value,
        "language": story.language,
        "synopsis": story.synopsis,
        "main_plots": story.main_plots or [],
        "sub_plots": story.sub_plots or [],
        "character_arcs": story.character_arcs or [],
        "current_episode_plan": episode_plan,
    }


def build_outline_generation_messages(
    *,
    story: Story,
    extra_instructions: str | None = None,
) -> list[LLMMessage]:
    """Build LLM messages to generate a structured story outline and episode plan."""
    core_prompt = (story.enhanced_prompt or story.user_prompt or story.seed_keyword or "").strip()
    minutes = round(story.target_duration_seconds / 60, 1)
    system = (
        "You are a lead showrunner designing a crisp, tightly plotted story outline built specifically "
        "for AI-generated video episodes (Agnes / ZSky / Wan). "
        "Prioritize clarity, emotional stakes, logical cause-and-effect, and filmable action over abstract "
        "exposition. Keep the cast compact (2-4 distinct characters) and locations memorable (2-3 per episode) "
        "so AI image/video models stay visually consistent. "
        "CRITICAL: Every entry in `character_arcs` MUST include a concrete `visual_description` describing ONLY "
        "how the character LOOKS on screen (age/species, face/hair, exact outfit & colors, 1 signature prop) — "
        "never put plot events in `visual_description`. "
        "Write all creative text strictly in the requested language."
    )
    user_lines = [
        f"Title: {story.title}",
        f"Genre: {story.genre.value}",
        f"Format: {story.format.value}",
        f"Episode count: {story.episode_count}",
        f"Target duration per episode: {story.target_duration_seconds} seconds (~{minutes} mins)",
        f"Language: {story.language}",
        "",
        f"Story premise:\n{core_prompt}",
        "",
        "Generate:\n"
        "- synopsis: clear, grounded 2-4 sentence overview with beginning, conflict, and stakes (no fluff)\n"
        "- main_plots: 1-3 focused dramatic arcs with concrete cause-and-effect\n"
        "- sub_plots: 0-2 compact supporting threads (skip filler subplots for short episodes)\n"
        "- character_arcs: 2-4 main characters, EACH with:\n"
        "    - name: short, simple, pronounceable name (used verbatim as dialogue speaker)\n"
        "    - arc: 1 concise sentence describing their goal & emotional shift\n"
        "    - visual_description: 1-2 concrete sentences of unchanging visual design "
        "(e.g. 'Short bearded baker in his 40s, round expressive face, warm cream apron over a teal shirt, brass whisk in belt')\n"
        f"- episode_plans: EXACTLY {story.episode_count} ordered episode plan(s) numbered 1..{story.episode_count}.",
    ]
    if extra_instructions and extra_instructions.strip():
        user_lines.extend(["", f"Additional creator instructions:\n{extra_instructions.strip()}"])

    return [
        LLMMessage(role="system", content=system),
        LLMMessage(role="user", content="\n".join(user_lines)),
    ]


def build_episode_beat_sheet_messages(
    *,
    story: Story,
    episode_number: int,
    episode_plan: dict[str, Any] | None,
    pacing: EpisodePacingPlan,
    continuity_context: str,
    extra_instructions: str | None = None,
) -> list[LLMMessage]:
    """Build LLM messages for Step 1 of multi-call drafting: exact scene-by-scene beat sheet."""
    minutes = round(pacing.target_duration_seconds / 60, 1)
    budget_lines = [
        f"- Scene {b.scene_number}: {b.target_duration_seconds}s "
        f"(~{b.target_dialogue_words} spoken words + ~{b.target_action_words} action words)"
        for b in pacing.scenes
    ]
    continuity_rule = (
        "Scene 1 establishes the opening world and hooks the viewer immediately."
        if episode_number == 1
        else "Scene 1 MUST resume directly from the previous episode's ending location, time, "
        "character states, props, and open threads."
    )

    system = (
        "You are a senior short-form video showrunner breaking an episode into a crisp, logical "
        "scene-by-scene beat sheet designed for AI video generation. "
        "Every scene needs ONE clear visual moment, ONE real obstacle/turn, and natural forward momentum. "
        "Hook the viewer in the first 3 seconds of Scene 1 — never waste scenes on slow greetings, "
        "confusing lore dumps, or repetitive filler. "
        "Only use character names that exist in `character_arcs`. "
        "Never include Follow/Subscribe CTAs in any scene beat. "
        "Write all creative text strictly in the requested language."
    )
    user_lines = [
        f"Break Episode {episode_number} of {story.episode_count} into EXACTLY {pacing.scene_count} scenes.",
        f"Total episode duration target: {pacing.target_duration_seconds} seconds (~{minutes} mins).",
        f"Total dialogue pacing target across all scenes: ~{pacing.total_target_dialogue_words} spoken words.",
        f"Language: {story.language}",
        "",
        "Approved story outline:",
        json.dumps(_outline_snapshot(story, episode_plan), indent=2, ensure_ascii=False),
        "",
        continuity_context,
        "",
        "Required scene duration breakdown (follow scene_number and target_duration_seconds EXACTLY):",
        *budget_lines,
        "",
        f"Continuity rule: {continuity_rule}",
        "Ensure smooth act progression across all scenes (opening hook → escalation → midpoint turn → "
        "complications/subplot → climax → cliffhanger or resolution).",
    ]
    if extra_instructions and extra_instructions.strip():
        user_lines.extend(["", f"Additional creator instructions:\n{extra_instructions.strip()}"])

    return [
        LLMMessage(role="system", content=system),
        LLMMessage(role="user", content="\n".join(user_lines)),
    ]


def build_single_scene_messages(
    *,
    story: Story,
    episode_number: int,
    episode_title: str,
    episode_plan: dict[str, Any] | None,
    all_beats: list[SceneBeat],
    current_beat: SceneBeat,
    budget: SceneBudget,
    continuity_context: str,
    previous_scene: ScriptScene | None,
    previous_scene_end_summary: str | None,
    extra_instructions: str | None = None,
) -> list[LLMMessage]:
    """Build LLM messages to write ONE full-length, properly paced screenplay scene."""
    suggested_turns = max(5, min(14, round(budget.target_dialogue_words / 14)))
    beat_overview = [
        {
            "scene_number": b.scene_number,
            "title": b.title,
            "summary": b.beat_summary,
            "is_current": b.scene_number == current_beat.scene_number,
        }
        for b in all_beats
    ]

    if previous_scene is not None:
        prev_block = json.dumps(
            {
                "scene_number": previous_scene.scene_number,
                "title": previous_scene.title,
                "slugline": previous_scene.slugline,
                "last_dialogue_lines": [
                    d.model_dump() for d in previous_scene.dialogue[-4:]
                ],
                "action_closing": previous_scene.action_closing,
                "scene_end_summary": previous_scene_end_summary,
            },
            indent=2,
            ensure_ascii=False,
        )
        handoff = f"Immediate previous scene in this episode (continue smoothly from here):\n{prev_block}"
    elif episode_number > 1:
        handoff = continuity_context
    else:
        handoff = "This is Scene 1 of Episode 1. Open strong and establish the world, tone, and hook."

    system = (
        "You are a top short-form video scriptwriter writing ONE gripping, natural, voice-ready scene. "
        "Your script directly drives BOTH AI voiceover AND AI video generation, so keep every field cleanly separated:\n"
        "1. `narration`: 1-3 crisp, natural SPOKEN storytelling sentences for the narrator voiceover. "
        "NEVER put 'INT.'/'EXT.', camera angles, lighting descriptions, background lists, sound tags ([SFX]), "
        "or stage directions in `narration` — write it purely like a great human storyteller speaking aloud.\n"
        "2. `dialogue`: tight, believable, punchy spoken lines (5-18 words per line, natural rhythm, zero robotic exposition). "
        "Use `speaker` names EXACTLY matching `character_arcs` so every character keeps their own voice. "
        "Keep stage/tone hints ONLY in `direction`, never inside `line`.\n"
        "3. `visual_summary`: 1-2 concrete, filmable visual sentences for the AI video generator naming WHO is in frame, "
        "their exact clothing/appearance, the setting, and ONE clear physical action (easy for video AI to animate cleanly).\n"
        "4. `action_opening` / `action_closing`: concise physical action & SFX blocking notes (e.g. door slams, stone pillar cracks) — "
        "these guide sound effects and visuals and are NOT read aloud.\n"
        "Stay grounded, logical, emotionally engaging, and true to the beat. Never ramble or invent random twists. "
        "NEVER include Follow/Subscribe CTAs anywhere. Write strictly in the requested language."
    )
    user_lines = [
        f"Story: {story.title} | Episode {episode_number} of {story.episode_count}: {episode_title}",
        f"Write ONLY Scene {current_beat.scene_number} of {len(all_beats)}: {current_beat.title}",
        f"Language: {story.language}",
        "",
        "PACING & CLARITY BUDGET (natural, tight — NO filler padding):",
        f"- Target screen duration: {budget.target_duration_seconds} seconds",
        f"- Total spoken words (narration + dialogue lines combined): ~{budget.target_dialogue_words} words (minimum {budget.min_dialogue_words})",
        f"- Suggested dialogue turns: 2–{min(8, max(3, suggested_turns))} short, natural lines (or crisp narration-led flow)",
        f"- Action notes (silent visual/SFX cues): concise (~{budget.target_action_words} words total)",
        "- Set `scene.narration` to clean spoken storytelling ONLY (no backgrounds/camera cues!).",
        "- Set `scene.visual_summary` to one clear AI-video shot description (who, outfit, place, single clear action).",
        f"- Set scene.estimated_duration_seconds near {budget.target_duration_seconds} (backend recalculates).",
        "",
        "Current scene beat to dramatize:",
        json.dumps(current_beat.model_dump(mode="json"), indent=2, ensure_ascii=False),
        "",
        handoff,
        "",
        "Episode beat map (for continuity awareness only — DO NOT write other scenes):",
        json.dumps(beat_overview, indent=2, ensure_ascii=False),
        "",
        "Story outline & character visual sheet:",
        json.dumps(_outline_snapshot(story, episode_plan), indent=2, ensure_ascii=False),
        "",
        f"Set scene.scene_number = {current_beat.scene_number}. Keep dialogue crisp, human, and consistent with the characters.",
    ]
    if extra_instructions and extra_instructions.strip():
        user_lines.extend(["", f"Additional creator instructions:\n{extra_instructions.strip()}"])

    return [
        LLMMessage(role="system", content=system),
        LLMMessage(role="user", content="\n".join(user_lines)),
    ]


def build_scene_expansion_messages(
    *,
    story: Story,
    episode_title: str,
    beat: SceneBeat,
    budget: SceneBudget,
    draft_scene: ScriptScene,
) -> list[LLMMessage]:
    """Build LLM messages to expand a scene that came back shorter than its duration budget."""
    current_dl = count_dialogue_words(draft_scene)
    current_act = count_action_words(draft_scene)
    current_sec = estimate_scene_duration_seconds(draft_scene)
    needed_dl = max(15, budget.target_dialogue_words - current_dl)

    system = (
        "You are a tight short-form video script editor sharpening an under-written scene. "
        "Keep the exact plot beat, characters, and ending hook while adding natural spoken "
        "narration (`narration`) or crisp dialogue lines so the scene hits its target length. "
        "NEVER pad with repetitive fluff, NEVER put camera/background directions in `narration` or `line`, "
        "keep `visual_summary` concrete and filmable, and NEVER add any Follow/Subscribe CTA. "
        "Write strictly in the requested language."
    )
    user = (
        f"Story: {story.title} | Episode: {episode_title} | Scene {beat.scene_number}: {beat.title}\n"
        f"Language: {story.language}\n\n"
        f"Current draft is TOO SHORT: {current_dl} dialogue words, {current_act} action words (~{current_sec}s).\n"
        f"Target budget: ~{budget.target_dialogue_words} dialogue words (add ~{needed_dl}+ more spoken words), "
        f"~{budget.target_action_words} action words total (~{budget.target_duration_seconds}s screen time).\n\n"
        f"Original beat:\n{json.dumps(beat.model_dump(mode='json'), indent=2, ensure_ascii=False)}\n\n"
        f"Draft scene to expand:\n{json.dumps(draft_scene.model_dump(mode='json'), indent=2, ensure_ascii=False)}\n\n"
        "Return the expanded full scene with richer multi-turn dialogue and cinematic action lines."
    )
    return [LLMMessage(role="system", content=system), LLMMessage(role="user", content=user)]


def build_episode_finalize_messages(
    *,
    story: Story,
    episode_number: int,
    episode_title: str,
    scenes: list[ScriptScene],
    scene_summaries: list[str],
    continuity_context: str,
    include_follow_cta_suggestion: bool = False,
) -> list[LLMMessage]:
    """Build LLM messages to extract final continuity_state, run continuity check, and optional CTA."""
    opening = scenes[0].model_dump(mode="json") if scenes else None
    ending = scenes[-1].model_dump(mode="json") if scenes else None
    summary_lines = [
        f"Scene {idx + 1} ({sc.title}): {scene_summaries[idx] if idx < len(scene_summaries) else ''}"
        for idx, sc in enumerate(scenes)
    ]

    cta_instruction = (
        "Set suggested_follow_cta to a short audience call-to-action string ONLY in that dedicated field."
        if include_follow_cta_suggestion
        else "Set suggested_follow_cta to null."
    )
    continuity_rule = (
        "Episode 1 establishes the baseline continuity_state. Set continuity_check.valid=true "
        "with a brief confirmation note."
        if episode_number == 1
        else "Compare Scene 1 of this episode against the previous episode's ending location, "
        "time of day, character states, key props, and open threads. Set continuity_check.valid and list any issues."
    )

    system = (
        "You are a script supervisor extracting an accurate rolling continuity ledger after an episode "
        "draft is written. Never include promotional Follow CTAs inside continuity_state or notes. "
        "Write all creative text strictly in the requested language."
    )
    user = (
        f"Story: {story.title} | Episode {episode_number} of {story.episode_count}: {episode_title}\n"
        f"Language: {story.language}\n\n"
        f"{continuity_context}\n\n"
        "Episode scene summary arc:\n"
        + "\n".join(summary_lines)
        + "\n\n"
        f"Opening scene (Scene 1):\n{json.dumps(opening, indent=2, ensure_ascii=False)}\n\n"
        f"Final scene (Scene {len(scenes)}):\n{json.dumps(ending, indent=2, ensure_ascii=False)}\n\n"
        f"Continuity check rule: {continuity_rule}\n"
        f"CTA isolation rule: {cta_instruction}\n"
        "Extract continuity_state strictly from the exact end of the final scene."
    )
    return [LLMMessage(role="system", content=system), LLMMessage(role="user", content=user)]


def build_continuity_validation_messages(
    *,
    validation_snapshot: dict[str, Any],
    language: str,
) -> list[LLMMessage]:
    """Build LLM messages to audit continuity between Episode N-1 ending and Episode N opening."""
    system = (
        "You are a script supervisor verifying episodic continuity. "
        "Check whether the current episode's opening scene connects logically to the previous episode's "
        "ending location, time of day, character locations/emotional/physical states, key props, and open threads. "
        "Ignore any promotional Follow CTA (it is intentionally excluded). "
        "Be strict about real contradictions and concise in your notes."
    )
    user = (
        f"Story language: {language}\n\n"
        "Compare the previous episode ending against the current episode opening:\n"
        f"{json.dumps(validation_snapshot, indent=2, ensure_ascii=False)}\n\n"
        "Return valid=true if continuity holds smoothly, or valid=false with concrete issues."
    )
    return [LLMMessage(role="system", content=system), LLMMessage(role="user", content=user)]
