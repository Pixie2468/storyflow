"""Dispatch lightweight CPU ffmpeg stitching to GitHub Actions (offloads Kaggle GPU)."""

from __future__ import annotations

import logging

import httpx

from storyverse.config import Settings, settings

logger = logging.getLogger(__name__)

_GITHUB_API_BASE = "https://api.github.com"


def is_github_stitch_configured(app_settings: Settings = settings) -> bool:
    return bool(
        app_settings.github_stitch_token.strip()
        and app_settings.github_stitch_repo.strip()
        and app_settings.github_stitch_workflow.strip()
    )


async def trigger_github_stitch_workflow(
    app_settings: Settings = settings,
    *,
    story_id: str | None = None,
) -> tuple[bool, str]:
    """Trigger `.github/workflows/ffmpeg-stitch.yml` via GitHub Actions workflow_dispatch."""
    token = app_settings.github_stitch_token.strip()
    repo = app_settings.github_stitch_repo.strip().strip("/")
    workflow = app_settings.github_stitch_workflow.strip()
    ref = app_settings.github_stitch_ref.strip() or "main"
    if not (token and repo and workflow):
        return False, "Missing GITHUB_STITCH_TOKEN, GITHUB_STITCH_REPO, or GITHUB_STITCH_WORKFLOW."

    url = f"{_GITHUB_API_BASE}/repos/{repo}/actions/workflows/{workflow}/dispatches"
    payload: dict[str, object] = {"ref": ref}
    if story_id:
        payload["inputs"] = {"story_id": story_id}

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                url,
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/vnd.github+json",
                    "X-GitHub-Api-Version": "2022-11-28",
                },
                json=payload,
            )
    except httpx.RequestError as exc:
        logger.warning("GitHub stitch workflow dispatch unreachable: %s", exc)
        return False, f"GitHub Actions dispatch unreachable: {exc}"

    if resp.status_code in (200, 201, 204):
        logger.info("Dispatched GitHub Actions ffmpeg stitch workflow (%s @ %s).", repo, ref)
        return True, f"Dispatched GitHub Actions workflow {workflow} ({repo}@{ref})."

    detail = resp.text[:250]
    logger.warning("GitHub stitch dispatch failed HTTP %s: %s", resp.status_code, detail)
    return False, f"GitHub Actions dispatch HTTP {resp.status_code}: {detail}"
