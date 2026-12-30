"""Duration-aware screenplay pacing calculations and scene allocation.

Grounds LLM scene generation in realistic spoken-word pacing rather than letting
the model invent arbitrary `estimated_duration_seconds` values on tiny scenes.
"""

from __future__ import annotations

from dataclasses import dataclass

from storyverse.modules.scripts.schemas import ScriptScene

# Realistic short-form AI video storytelling pacing:
# - Spoken narration + dialogue averages ~140 words/min with natural pauses.
# - Visual action lines do NOT get read aloud; they represent silent visual beats.
DIALOGUE_WORDS_PER_MINUTE = 140
ACTION_WORDS_PER_MINUTE = 280
ACTION_OVERLAP_FACTOR = 0.25
SECONDS_PER_DIALOGUE_TURN = 0.65

# Target density per second of screen time when prompting the LLM.
TARGET_DIALOGUE_WPS = 1.95  # ~117 spoken words / minute (tight, engaging video voiceover!)
TARGET_ACTION_WPS = 0.65    # concise filmable action & SFX notes (never spoken)
MIN_DIALOGUE_RATIO = 0.58   # Only expand genuinely stubby scenes (avoid forcing filler!)
MIN_ACTION_RATIO = 0.4

# Scene sizing bounds so no single call is asked to write > ~75s of screenplay.
MIN_SCENE_SECONDS = 25
IDEAL_SCENE_SECONDS = 55
MAX_SCENE_SECONDS = 75
MAX_SCENES_PER_EPISODE = 30


@dataclass(frozen=True, slots=True)
class SceneBudget:
    scene_number: int
    target_duration_seconds: int
    target_dialogue_words: int
    min_dialogue_words: int
    target_action_words: int
    min_action_words: int


@dataclass(frozen=True, slots=True)
class EpisodePacingPlan:
    target_duration_seconds: int
    scene_count: int
    total_target_dialogue_words: int
    total_target_action_words: int
    scenes: list[SceneBudget]


def count_dialogue_words(scene: ScriptScene) -> int:
    """Count all SPOKEN words (voiceover narration + dialogue lines — excludes action notes)."""
    spoken = sum(len(entry.line.split()) for entry in scene.dialogue)
    if scene.narration and scene.narration.strip():
        spoken += len(scene.narration.split())
    return spoken


def count_action_words(scene: ScriptScene) -> int:
    return len(scene.action_opening.split()) + len(scene.action_closing.split())


def count_total_words(scene: ScriptScene) -> int:
    return count_dialogue_words(scene) + count_action_words(scene)


def estimate_scene_duration_seconds(scene: ScriptScene) -> int:
    """Compute realistic screen duration from actual dialogue words, action words, and beats."""
    dialogue_words = count_dialogue_words(scene)
    action_words = count_action_words(scene)
    dialogue_sec = (dialogue_words / DIALOGUE_WORDS_PER_MINUTE) * 60.0
    action_sec = (action_words / ACTION_WORDS_PER_MINUTE) * 60.0 * ACTION_OVERLAP_FACTOR
    turn_sec = len(scene.dialogue) * SECONDS_PER_DIALOGUE_TURN
    return max(10, round(dialogue_sec + action_sec + turn_sec))


def scene_needs_expansion(scene: ScriptScene, budget: SceneBudget) -> bool:
    """Return True only when a generated scene is genuinely too short (avoid padding weird filler)."""
    dialogue_words = count_dialogue_words(scene)
    actual_sec = estimate_scene_duration_seconds(scene)
    return (
        dialogue_words < budget.min_dialogue_words
        and actual_sec < round(budget.target_duration_seconds * 0.65)
    )


def plan_episode_pacing(target_duration_seconds: int) -> EpisodePacingPlan:
    """Split an episode duration into well-sized scene budgets."""
    total_sec = max(30, target_duration_seconds)
    if total_sec <= 70:
        scene_count = 2
    else:
        raw_count = round(total_sec / IDEAL_SCENE_SECONDS)
        min_needed = (total_sec + MAX_SCENE_SECONDS - 1) // MAX_SCENE_SECONDS
        scene_count = max(2, min_needed, raw_count)
    scene_count = min(MAX_SCENES_PER_EPISODE, scene_count)

    base_sec = total_sec // scene_count
    remainder = total_sec % scene_count

    budgets: list[SceneBudget] = []
    for idx in range(scene_count):
        sec = base_sec + (1 if idx < remainder else 0)
        sec = max(MIN_SCENE_SECONDS, sec)
        target_dl = max(35, round(sec * TARGET_DIALOGUE_WPS))
        target_act = max(30, round(sec * TARGET_ACTION_WPS))
        budgets.append(
            SceneBudget(
                scene_number=idx + 1,
                target_duration_seconds=sec,
                target_dialogue_words=target_dl,
                min_dialogue_words=max(25, round(target_dl * MIN_DIALOGUE_RATIO)),
                target_action_words=target_act,
                min_action_words=max(20, round(target_act * MIN_ACTION_RATIO)),
            )
        )

    return EpisodePacingPlan(
        target_duration_seconds=total_sec,
        scene_count=scene_count,
        total_target_dialogue_words=sum(b.target_dialogue_words for b in budgets),
        total_target_action_words=sum(b.target_action_words for b in budgets),
        scenes=budgets,
    )
