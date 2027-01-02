"""Unit tests for Voice-to-Board Autopilot slot locking, judging clamps, and DAG ordering."""

from __future__ import annotations

from storyverse.modules.autopilot.schemas import JudgedSlotsOutput, RawSpokenSlots
from storyverse.modules.autopilot.service import (
    build_initial_autopilot_plan,
    merge_and_clamp_slots,
    normalize_aspect_ratio_value,
    normalize_language_value,
    normalize_platforms_value,
    normalize_visual_style_value,
    pick_next_eligible_stages,
)


def test_user_spoken_fields_always_win_over_judge() -> None:
    transcript = (
        "I want a 3d episodic story in Hindi about haunted local trains "
        "to upload on Insta and YouTube"
    )
    raw = RawSpokenSlots(
        topic="haunted local trains",
        format="episodic",
        language="Hindi",
        visual_style="3d",
        target_platforms=["insta", "yt"],
    )
    # Malicious/noisy judge attempts to overwrite locked user fields!
    judged = JudgedSlotsOutput(
        title="Aakhri Local",
        genre="horror",
        format="single",
        episode_count=3,
        duration_preset="0-1 min",
        target_duration_seconds=60,
        language="English",
        visual_style="2d_cartoon",
        aspect_ratio="9:16",
        voice_mode="multi_voice",
        include_sfx=True,
        include_follow_cta=True,
        target_platforms=["facebook"],
        reasons={
            "genre": "Haunted train topic fits horror.",
            "aspect_ratio": "Reels and Shorts prefer 9:16 vertical.",
        },
    )

    user_locked, resolved, sources = merge_and_clamp_slots(
        transcript=transcript,
        raw_slots=raw,
        judged=judged,
    )

    assert user_locked["format"] == "episodic"
    assert resolved.format == "episodic"
    assert resolved.language == "Hindi"
    assert resolved.visual_style == "3d_animation"
    assert resolved.target_platforms == ["instagram", "youtube"]
    assert resolved.genre == "horror"
    assert resolved.episode_count == 3
    assert resolved.aspect_ratio == "9:16"
    assert resolved.title == "Aakhri Local"

    assert sources["language"].source == "user"
    assert sources["visual_style"].source == "user"
    assert sources["format"].source == "user"
    assert sources["target_platforms"].source == "user"
    assert sources["genre"].source == "judge"
    assert sources["genre"].reason == "Haunted train topic fits horror."


def test_single_topic_only_uses_judge_to_decide_format_and_defaults() -> None:
    transcript = "make a video about why the sky is blue"
    raw = RawSpokenSlots(topic="why the sky is blue")
    judged = JudgedSlotsOutput(
        title="Why Is Sky Blue?",
        genre="educational",
        format="single",
        episode_count=4,  # Should be clamped to 1 because format=single!
        duration_preset="0-1 min",
        target_duration_seconds=55,
        visual_style="comic_explainer",
        voice_mode="narrator",
    )

    _locked, resolved, sources = merge_and_clamp_slots(
        transcript=transcript,
        raw_slots=raw,
        judged=judged,
    )

    assert resolved.format == "single"
    assert resolved.episode_count == 1
    assert resolved.genre == "educational"
    assert resolved.visual_style == "comic_explainer"
    assert resolved.voice_mode == "narrator"
    assert resolved.aspect_ratio == "9:16"  # Default platforms include IG + YT
    assert resolved.target_platforms == ["instagram", "youtube"]
    assert sources["format"].source == "judge"


def test_explicit_episode_count_infers_episodic_when_format_omitted() -> None:
    raw = RawSpokenSlots(topic="royal betrayal in Jaipur", episode_count=4)
    judged = JudgedSlotsOutput(format="single", genre="historical")

    _locked, resolved, sources = merge_and_clamp_slots(
        transcript="4 part story about royal betrayal in Jaipur",
        raw_slots=raw,
        judged=judged,
    )

    assert resolved.format == "episodic"
    assert resolved.episode_count == 4
    assert sources["format"].source == "user"


def test_normalizers_avoid_false_positives() -> None:
    assert normalize_language_value("this") is None
    assert normalize_language_value("something") is None
    assert normalize_language_value("Hindi") == "Hindi"
    assert normalize_language_value("hinglish") == "Hindi"
    assert normalize_language_value("gu-IN") == "Gujarati"
    assert normalize_language_value("en-IN") == "English"

    assert normalize_visual_style_value("pixar") == "3d_animation"
    assert normalize_visual_style_value("cartoon") == "2d_cartoon"
    assert normalize_visual_style_value("live action") == "real_person"
    assert normalize_aspect_ratio_value("vertical") == "9:16"
    assert normalize_aspect_ratio_value("wide") == "16:9"
    assert normalize_platforms_value(["IG", "YouTube Shorts", "fb"]) == [
        "instagram",
        "youtube",
        "facebook",
    ]


def test_autopilot_dag_order_and_soft_failures() -> None:
    raw = RawSpokenSlots(topic="midnight chai stall mystery", language="Hindi")
    _locked, resolved, sources = merge_and_clamp_slots(
        transcript="midnight chai stall mystery",
        raw_slots=raw,
        judged=JudgedSlotsOutput(format="episodic", genre="mystery"),
    )
    plan = build_initial_autopilot_plan(
        transcript="midnight chai stall mystery",
        user_slots=_locked,
        resolved=resolved,
        field_sources=sources,
    )

    assert pick_next_eligible_stages(plan) == ["enhance_prompt"]

    plan["stages"]["enhance_prompt"]["status"] = "completed"
    assert pick_next_eligible_stages(plan) == ["outline"]

    plan["stages"]["outline"]["status"] = "completed"
    assert set(pick_next_eligible_stages(plan)) == {"metadata", "scripts", "characters"}

    # Metadata finishes, characters still running -> thumbnail WAITS for characters
    # so Vault <-> Thumbnail <-> Video share the exact same cast portraits!
    plan["stages"]["metadata"]["status"] = "completed"
    plan["stages"]["scripts"]["status"] = "running"
    plan["stages"]["characters"]["status"] = "running"
    assert pick_next_eligible_stages(plan) == []

    # Scripts finishes -> audio unlocks; thumbnail & submit_video wait for characters
    plan["stages"]["scripts"]["status"] = "completed"
    assert pick_next_eligible_stages(plan) == ["audio"]

    # Audio finishes while characters soft-failed -> BOTH thumbnail & submit_video unlock!
    plan["stages"]["audio"]["status"] = "completed"
    plan["stages"]["characters"]["status"] = "failed"
    assert set(pick_next_eligible_stages(plan)) == {"thumbnail", "submit_video"}
