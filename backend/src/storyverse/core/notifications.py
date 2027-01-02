"""Transactional email notifications via coss.com or Resend."""

from __future__ import annotations

import hashlib
import html
import logging
from typing import Any

import httpx

from storyverse.config import Settings, settings

logger = logging.getLogger(__name__)


def _build_video_ready_content(
    *,
    story_title: str,
    story_id: str,
    video_url: str,
    thumbnail_url: str | None,
    frontend_url: str,
) -> tuple[str, str, str]:
    safe_title = story_title.strip() or "Your StoryFlow video"
    esc_title = html.escape(safe_title)
    board_url = f"{frontend_url.rstrip('/')}/production-studio?story={story_id}"
    esc_board = html.escape(board_url)
    esc_video = html.escape(video_url)
    subject = f"Your video is ready: {safe_title}"

    thumb_block = ""
    if thumbnail_url and thumbnail_url.startswith(("http://", "https://")):
        esc_thumb = html.escape(thumbnail_url)
        thumb_block = (
            f'<p style="margin:16px 0;">'
            f'<img src="{esc_thumb}" alt="{esc_title}" '
            f'style="max-width:100%;border-radius:10px;border:1px solid #e6e4df;" />'
            f"</p>"
        )

    html_body = (
        '<div style="font-family:Inter,system-ui,-apple-system,sans-serif;'
        'max-width:560px;margin:0 auto;padding:24px;color:#171715;background:#faf9f6;">'
        '<p style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;'
        'color:#78746c;margin:0 0 8px;">StoryFlow · Video Ready</p>'
        f'<h1 style="font-size:24px;line-height:1.25;margin:0 0 12px;">{esc_title}</h1>'
        '<p style="font-size:14px;line-height:1.55;color:#4a4843;margin:0 0 16px;">'
        "Your final MP4 has finished rendering and is ready to review, download, or schedule."
        "</p>"
        f"{thumb_block}"
        '<p style="margin:20px 0;">'
        f'<a href="{esc_board}" style="display:inline-block;background:#171715;color:#fff;'
        'text-decoration:none;padding:11px 18px;border-radius:8px;font-size:13px;'
        'font-weight:600;margin-right:10px;">Open on Board</a>'
        f'<a href="{esc_video}" style="display:inline-block;border:1px solid #d7d3cb;'
        'color:#171715;text-decoration:none;padding:10px 16px;border-radius:8px;'
        'font-size:13px;font-weight:500;">Watch MP4</a>'
        "</p>"
        "</div>"
    )
    text_body = (
        f"Your video is ready: {safe_title}\n\n"
        f"Open on Board: {board_url}\n"
        f"Direct MP4: {video_url}\n"
    )
    return subject, html_body, text_body


async def send_email(
    *,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str,
    idempotency_key: str | None = None,
    cfg: Settings = settings,
) -> bool:
    """Send a transactional email via coss.com (preferred when set) or Resend.

    Returns ``True`` when accepted by the provider, ``False`` if unconfigured or failed.
    Never raises so email hiccups never break video rendering.
    """
    recipient = to_email.strip()
    if not recipient or "@" not in recipient:
        return False

    coss_key = cfg.coss_api_key.strip()
    coss_from = cfg.coss_from_email.strip()
    if coss_key and coss_from:
        headers: dict[str, str] = {
            "Authorization": f"Bearer {coss_key}",
            "Content-Type": "application/json",
        }
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key[:128]
        payload: dict[str, Any] = {
            "from": coss_from,
            "to": [recipient],
            "subject": subject,
            "html": html_body,
            "text": text_body,
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(
                    "https://api.coss.com/v1/emails",
                    headers=headers,
                    json=payload,
                )
            if res.status_code in {200, 201, 202}:
                logger.info("Sent email via coss.com to %s (%s)", recipient, res.status_code)
                return True
            logger.warning(
                "coss.com email failed (%s): %s",
                res.status_code,
                res.text[:300],
            )
            return False
        except Exception as exc:
            logger.warning("coss.com email error: %s", exc)
            return False

    resend_key = cfg.resend_api_key.strip()
    resend_from = cfg.resend_from_email.strip()
    if resend_key and resend_from:
        headers = {
            "Authorization": f"Bearer {resend_key}",
            "Content-Type": "application/json",
        }
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key[:128]
        payload = {
            "from": resend_from,
            "to": [recipient],
            "subject": subject,
            "html": html_body,
            "text": text_body,
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(
                    "https://api.resend.com/emails",
                    headers=headers,
                    json=payload,
                )
            if res.status_code in {200, 201, 202}:
                logger.info("Sent email via Resend to %s (%s)", recipient, res.status_code)
                return True
            logger.warning(
                "Resend email failed (%s): %s",
                res.status_code,
                res.text[:300],
            )
            return False
        except Exception as exc:
            logger.warning("Resend email error: %s", exc)
            return False

    return False


async def send_video_ready_email(
    *,
    to_email: str | None,
    story_title: str,
    story_id: str,
    video_url: str,
    thumbnail_url: str | None = None,
    cfg: Settings = settings,
) -> bool:
    """Send a 'video is ready' notification with an idempotency key per story + URL."""
    if not to_email:
        return False
    subject, html_body, text_body = _build_video_ready_content(
        story_title=story_title,
        story_id=story_id,
        video_url=video_url,
        thumbnail_url=thumbnail_url,
        frontend_url=cfg.frontend_app_url,
    )
    url_hash = hashlib.sha256(video_url.encode("utf-8")).hexdigest()[:16]
    key = f"video-ready:{story_id}:{url_hash}"
    return await send_email(
        to_email=to_email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        idempotency_key=key,
        cfg=cfg,
    )
