"""Headless Kaggle kernel auto-starter using Kaggle's official REST API (no CLI needed)."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import httpx

from storyverse.config import Settings, settings

logger = logging.getLogger(__name__)

_KAGGLE_API_BASE = "https://www.kaggle.com/api/v1"


def is_kaggle_auto_start_configured(app_settings: Settings = settings) -> bool:
    return bool(
        app_settings.kaggle_auto_start
        and app_settings.kaggle_username.strip()
        and app_settings.kaggle_key.strip()
        and app_settings.kaggle_kernel_slug.strip()
    )


def _kaggle_auth_kwargs(username: str, api_key: str) -> dict[str, Any]:
    """Support both new Kaggle Bearer tokens (`KGAT_...`) and legacy Basic `(username, key)`."""
    if api_key.startswith("KGAT_"):
        return {"headers": {"Authorization": f"Bearer {api_key}"}}
    return {"auth": (username, api_key)}


async def _fetch_existing_kernel_source(
    client: httpx.AsyncClient,
    *,
    username: str,
    api_key: str,
    slug: str,
) -> tuple[str | None, str]:
    """Pull already-pushed notebook source from Kaggle (used on Vercel where notebooks/ is ignored)."""
    owner, kernel_name = slug.split("/", 1)
    try:
        resp = await client.get(
            f"{_KAGGLE_API_BASE}/kernels/pull",
            params={"userName": owner, "kernelSlug": kernel_name},
            **_kaggle_auth_kwargs(username, api_key),
        )
    except httpx.RequestError as exc:
        return None, f"Kaggle pull unreachable: {exc}"
    if resp.status_code >= 400:
        return None, f"Kaggle pull HTTP {resp.status_code}: {resp.text[:250]}"
    data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
    blob = data.get("blob") if isinstance(data, dict) else None
    source = blob.get("source") if isinstance(blob, dict) else None
    if isinstance(source, str) and source.strip():
        return source, ""
    return None, "Kaggle pull returned empty notebook source. Push storyverse_gpu_worker.ipynb once in Kaggle."


async def trigger_kaggle_kernel(
    app_settings: Settings = settings,
    *,
    notebook_path: Path | None = None,
) -> tuple[bool, str]:
    """Push/start the Kaggle GPU worker notebook headlessly via Kaggle REST API.

    - In local dev / Docker: reads `notebooks/storyverse_gpu_worker.ipynb` directly.
    - On Vercel (`backend/` Root Directory, where `notebooks/` is excluded): pulls the
      existing notebook source from your Kaggle account and pushes a fresh GPU commit run.
    """
    username = app_settings.kaggle_username.strip()
    api_key = app_settings.kaggle_key.strip()
    slug_raw = app_settings.kaggle_kernel_slug.strip().strip("/")
    if not (username and api_key and slug_raw):
        return False, "Missing KAGGLE_USERNAME, KAGGLE_KEY, or KAGGLE_KERNEL_SLUG."

    slug = slug_raw if "/" in slug_raw else f"{username}/{slug_raw}"
    title = slug.split("/", 1)[1].replace("-", " ").title()

    nb_text: str | None = None
    candidates = [
        notebook_path,
        Path(__file__).resolve().parents[5] / "notebooks" / "storyverse_gpu_worker.ipynb",
        Path.cwd().parent / "notebooks" / "storyverse_gpu_worker.ipynb",
    ]
    for cand in candidates:
        if cand is not None and cand.exists():
            nb_text = cand.read_text(encoding="utf-8")
            break

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            if nb_text is None:
                nb_text, pull_err = await _fetch_existing_kernel_source(
                    client,
                    username=username,
                    api_key=api_key,
                    slug=slug,
                )
                if nb_text is None:
                    return False, pull_err

            payload: dict[str, Any] = {
                "newTitle": title,
                "text": nb_text,
                "language": "python",
                "kernelType": "notebook",
                "isPrivate": True,
                "enableGpu": True,
                "enableTpu": False,
                "enableInternet": True,
                "slug": slug,
                "datasetDataSources": [],
                "competitionDataSources": [],
                "kernelDataSources": [],
                "modelDataSources": [],
                "categoryIds": [],
            }
            resp = await client.post(
                f"{_KAGGLE_API_BASE}/kernels/push",
                json=payload,
                **_kaggle_auth_kwargs(username, api_key),
            )
    except httpx.RequestError as exc:
        logger.warning("Failed contacting Kaggle API to start kernel %s: %s", slug, exc)
        return False, f"Kaggle API unreachable: {exc}"

    if resp.status_code >= 400:
        msg = f"Kaggle API HTTP {resp.status_code}: {resp.text[:250]}"
        logger.warning("Kaggle kernel push failed for %s: %s", slug, msg)
        return False, msg

    data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
    version_num = data.get("versionNumber")
    logger.info("Triggered Kaggle headless GPU worker %s (version=%s)", slug, version_num)
    return True, f"Started Kaggle GPU worker {slug}" + (f" (v{version_num})" if version_num else "")


async def get_kaggle_kernel_status(
    app_settings: Settings = settings,
) -> tuple[str | None, str | None]:
    """Fetch live Kaggle kernel state (`queued`, `running`, `complete`, `error`, `cancelAcknowledged`).

    Returns `(status, failure_message)`. Safe to call frequently (read-only metadata endpoint).
    """
    username = app_settings.kaggle_username.strip()
    api_key = app_settings.kaggle_key.strip()
    slug_raw = app_settings.kaggle_kernel_slug.strip().strip("/")
    if not (username and api_key and slug_raw):
        return None, None
    slug = slug_raw if "/" in slug_raw else f"{username}/{slug_raw}"
    owner, kernel_name = slug.split("/", 1)
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                f"{_KAGGLE_API_BASE}/kernels/status",
                params={"userName": owner, "kernelSlug": kernel_name},
                **_kaggle_auth_kwargs(username, api_key),
            )
    except httpx.RequestError as exc:
        logger.debug("Kaggle status check unreachable: %s", exc)
        return None, None
    if resp.status_code >= 400:
        return None, None
    data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
    status = str(data.get("status") or "").strip().lower() or None
    failure = str(data.get("failureMessage") or "").strip() or None
    return status, failure
