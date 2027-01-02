"""Helpers to snapshot and switch per-episode media state without losing prior episodes."""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.core.exceptions import NotFoundError
from storyverse.modules.scripts.models import Episode
from storyverse.modules.stories.models import Story

logger = logging.getLogger(__name__)


def get_active_episode_number(story: Story) -> int:
    """Resolve the currently active episode number from autopilot or video plan."""
    ap = story.autopilot_plan if isinstance(story.autopilot_plan, dict) else {}
    if ap.get("active_episode"):
        try:
            return max(1, int(ap["active_episode"]))
        except (TypeError, ValueError):
            pass
    rp = story.video_reel_plan if isinstance(story.video_reel_plan, dict) else {}
    if rp.get("episode_number"):
        try:
            return max(1, int(rp["episode_number"]))
        except (TypeError, ValueError):
            pass
    return 1


async def get_episode_row(
    db: AsyncSession,
    story_id: Any,
    episode_number: int,
) -> Episode | None:
    stmt = select(Episode).where(
        Episode.story_id == story_id,
        Episode.episode_number == episode_number,
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def snapshot_story_to_episode(
    db: AsyncSession,
    story: Story,
    episode_number: int | None = None,
) -> Episode | None:
    """Save the Story's active cover, voice, video URL, and shot plan onto its Episode row."""
    ep_num = episode_number if episode_number is not None else get_active_episode_number(story)
    ep = await get_episode_row(db, story.id, ep_num)
    if ep is None:
        return None

    # Only overwrite episode fields with matching episode media (never leak Ep 2 into Ep 1).
    rp = dict(story.video_reel_plan) if isinstance(story.video_reel_plan, dict) else None
    rp_ep = rp.get("episode_number") if rp else None
    if rp is None or rp_ep is None or int(rp_ep) == ep_num:
        ep.video_url = story.video_url
        ep.video_reel_plan = rp

    if story.thumbnail_url:
        ep.thumbnail_url = story.thumbnail_url
    if story.thumbnail_prompt:
        ep.thumbnail_prompt = story.thumbnail_prompt
    if story.audio_url:
        ep.audio_url = story.audio_url
    if story.audio_duration_seconds is not None:
        ep.audio_duration_seconds = story.audio_duration_seconds
    if story.audio_timeline:
        ep.audio_timeline = list(story.audio_timeline)

    await db.flush()
    return ep


async def activate_episode_on_story(
    db: AsyncSession,
    story: Story,
    target_episode_number: int,
) -> Episode:
    """Save the currently open episode, then load the target episode's media onto the Story."""
    current_ep_num = get_active_episode_number(story)
    if current_ep_num != target_episode_number:
        await snapshot_story_to_episode(db, story, episode_number=current_ep_num)

    target_ep = await get_episode_row(db, story.id, target_episode_number)
    if target_ep is None:
        raise NotFoundError(f"Episode {target_episode_number} not found for this story.")

    story.thumbnail_url = target_ep.thumbnail_url
    story.thumbnail_prompt = target_ep.thumbnail_prompt
    story.audio_url = target_ep.audio_url
    story.audio_duration_seconds = target_ep.audio_duration_seconds
    story.audio_timeline = (
        list(target_ep.audio_timeline) if target_ep.audio_timeline else None
    )
    story.video_url = target_ep.video_url
    story.video_reel_plan = (
        dict(target_ep.video_reel_plan)
        if isinstance(target_ep.video_reel_plan, dict)
        else None
    )

    if isinstance(story.autopilot_plan, dict) and story.autopilot_plan.get("enabled"):
        ap = dict(story.autopilot_plan)
        prev_max = int(ap.get("max_episode_started") or 1)
        ap["max_episode_started"] = max(prev_max, current_ep_num, target_episode_number)
        ap["active_episode"] = target_episode_number
        story.autopilot_plan = ap

    await db.flush()
    logger.info(
        "Activated episode %d on story %s (previous=%d snapshotted)",
        target_episode_number,
        story.id,
        current_ep_num,
    )
    return target_ep
