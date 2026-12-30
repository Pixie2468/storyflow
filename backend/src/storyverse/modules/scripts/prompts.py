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
        "You are a lead Bollywood / Indian web-series showrunner designing a crisp, crowd-pleasing "
        "story outline for a dialogue-driven animated video (Shorts / Reels). "
        "Every story must feel lively, relatable, funny or dramatic, and 100% Indian in rhythm and heart "
        "(sharp banter, clever jugad, family/friend/shopkeeper chemistry, dramatic turn, mass payoff). "
        "NO weird abstract plots, NO slow lore dumps, NO stiff robotic writing. "
        "Keep the cast small (2–4 distinct characters) and settings iconic (1–2 Indian locations per episode). "
        "CRITICAL: Every entry in `character_arcs` MUST set:\n"
        "- `gender`: strictly `'male'` or `'female'` (controls voice casting — NEVER omit!)\n"
        "- `visual_description`: ONLY unchanging visual appearance in clean flat 2D Indian cartoon style "
        "(age, hair/mustache, skin tone, solid-color kurta/shirt/turban/sari/dupatta, 1 prop — NO plot events!).\n"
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
        "- synopsis: punchy, entertaining 2-3 sentence Bollywood-style overview (hook, masala conflict, payoff)\n"
        "- main_plots: 1-2 crisp dramatic/comedy arcs with real cause-and-effect\n"
        "- sub_plots: 0-1 tight side thread (skip filler for short episodes)\n"
        "- character_arcs: 2-4 memorable Indian characters, EACH with:\n"
        "    - name: short, natural Indian first name (used verbatim as dialogue speaker, e.g. Rohan, Meera, Chacha, Priya, Kabir, Baa)\n"
        "    - gender: EXACTLY 'male' or 'female'\n"
        "    - arc: 1 crisp sentence describing what they want & how they change\n"
        "    - visual_description: 1-2 concrete visual sentences (e.g. 'Cheerful 22-year-old Indian boy, spiky black hair, solid navy-blue collared shirt, cream trousers')\n"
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
        "You are a hit Bollywood dialogue-drama showrunner breaking an episode into a snappy, "
        "binge-worthy beat sheet. Structure it like a classic 3-act Indian short:\n"
        "- Opening Hook (first 3 seconds): bold dialogue, hilarious problem, argument, or shock reveal — NEVER 'it is dark and hero walks in'!\n"
        "- Middle Tadka: playful banter, rising ego/rivalry, misunderstanding, clever jugad, emotional tension.\n"
        "- Mass Payoff / Twist: punchy comeback, smart twist, heartwarming beat, or cliffhanger.\n"
        "Only use character names from `character_arcs`. Never include Follow/Subscribe CTAs. "
        "Write strictly in the requested language."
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

    lang_low = story.language.strip().lower()
    if lang_low == "hindi":
        lang_voice_rule = (
            "Write dialogue in NATURAL spoken Bollywood Hindi using Devanagari script "
            "(everyday filmi/conversational tone — warm, witty, punchy, NOT stiff textbook Shuddh Hindi!)."
        )
    elif lang_low == "gujarati":
        lang_voice_rule = (
            "Write dialogue in NATURAL spoken Gujarati using Gujarati script "
            "(warm, witty everyday Kathiyawadi/Amdavadi family-comedy warmth — NOT stiff textbook prose!)."
        )
    else:
        lang_voice_rule = (
            "Write dialogue in NATURAL spoken Indian English (crisp, lively, warm Bollywood banter — "
            "short punchy sentences real young Indians actually say; light familiar words like 'bhai', "
            "'yaar', 'arre', 'boss', 'ji' are welcome where natural, no cringey stereotypes!)."
        )

    system = (
        "You are a superstar Bollywood dialogue writer scripting ONE punchy, hilarious, or gripping "
        "animated scene where the ENTIRE story is told through CHARACTER DIALOGUE ONLY.\n"
        "STRICT RULES:\n"
        f"1. LANGUAGE & FEEL: {lang_voice_rule}\n"
        "2. DIALOGUE ONLY (`scene.narration = null`): Do NOT write narrator lines or read background "
        "descriptions aloud! Everything the viewer hears MUST be characters talking to each other "
        "like real Indians — fast, emotional, funny, witty, full of chemistry and subtext (4–16 words per line, "
        "zero robotic exposition, zero 'It is dark and the hero is walking'!).\n"
        "3. EXACT SPEAKER & GENDER: Every `dialogue` entry MUST use a `speaker` name matching "
        "`character_arcs` EXACTLY, and MUST set `gender` to EXACTLY `'male'` or `'female'` matching that "
        "character (CRITICAL for voice casting — never let a boy get a female voice!).\n"
        "4. SILENT VISUAL NOTES ONLY: Put ALL scenery, props, camera framing, and physical actions "
        "strictly inside `visual_summary`, `action_opening`, and `action_closing` (these guide the AI video "
        "model & Foley SFX and are NEVER read aloud!).\n"
        "5. Keep `visual_summary` crisp and centered (WHO is in frame, exact solid-color outfit, simple clean Indian setting, "
        "ONE clear emotion/action, NO text/logos on stalls or shirts, NO half-cropped edge characters).\n"
        "NEVER include Follow/Subscribe CTAs anywhere."
    )
    user_lines = [
        f"Story: {story.title} | Episode {episode_number} of {story.episode_count}: {episode_title}",
        f"Write ONLY Scene {current_beat.scene_number} of {len(all_beats)}: {current_beat.title}",
        f"Language: {story.language}",
        "",
        "PACING & DIALOGUE BUDGET (snappy Bollywood banter — NO filler padding):",
        f"- Target screen duration: {budget.target_duration_seconds} seconds",
        f"- Spoken dialogue words target: ~{budget.target_dialogue_words} words (minimum {budget.min_dialogue_words})",
        f"- Suggested back-and-forth turns: {max(5, min(14, suggested_turns + 2))} crisp, lively lines",
        "- Set `scene.narration = null` (DIALOGUE ONLY — zero narrator reading backgrounds!).",
        "- Set `gender` ('male' or 'female') on EVERY single dialogue line matching `character_arcs`.",
        "- Set `scene.visual_summary` to one clean centered visual frame (who, solid outfit, Indian setting, 1 simple action).",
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
        "Story outline & character visual/gender sheet:",
        json.dumps(_outline_snapshot(story, episode_plan), indent=2, ensure_ascii=False),
        "",
        f"Set scene.scene_number = {current_beat.scene_number}. Make every line feel alive, funny/dramatic, and 100% speakable!",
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
        "You are a Bollywood dialogue doctor punching up an under-written scene. "
        "Keep `scene.narration = null` (DIALOGUE ONLY — zero narrator lines reading backgrounds!). "
        "Add lively, natural back-and-forth Indian dialogue lines with humor, tension, and emotion — "
        "every line MUST include `gender` ('male' or 'female') matching `character_arcs`. "
        "NEVER pad with robotic fluff, NEVER add any Follow/Subscribe CTA. "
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
