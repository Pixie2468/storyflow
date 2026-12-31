"""Real direct publishing to YouTube Shorts, Instagram Reels, and Facebook Video."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

import httpx

from storyverse.config import Settings, settings
from storyverse.modules.distribution.schemas import (
    ChannelStatusItem,
    ChannelStatusResponse,
    DirectPublishRequest,
    DirectPublishResponse,
    PlatformPublishResult,
)

logger = logging.getLogger(__name__)


def get_channels_status(cfg: Settings = settings) -> ChannelStatusResponse:
    yt_missing = [
        name
        for name, val in (
            ("YOUTUBE_CLIENT_ID", cfg.youtube_client_id),
            ("YOUTUBE_CLIENT_SECRET", cfg.youtube_client_secret),
            ("YOUTUBE_REFRESH_TOKEN", cfg.youtube_refresh_token),
        )
        if not val.strip()
    ]
    ig_missing = [
        name
        for name, val in (
            ("META_IG_USER_ID", cfg.meta_ig_user_id),
            ("META_ACCESS_TOKEN", cfg.meta_access_token),
        )
        if not val.strip()
    ]
    fb_token = (cfg.meta_page_access_token or cfg.meta_access_token).strip()
    fb_missing = [
        name
        for name, val in (
            ("META_PAGE_ID", cfg.meta_page_id),
            ("META_PAGE_ACCESS_TOKEN", fb_token),
        )
        if not val.strip()
    ]
    return ChannelStatusResponse(
        channels=[
            ChannelStatusItem(
                platform="youtube",
                configured=not yt_missing,
                missing_env=yt_missing,
                note="YouTube Data API v3 (Shorts / Video upload)",
            ),
            ChannelStatusItem(
                platform="instagram",
                configured=not ig_missing,
                missing_env=ig_missing,
                note="Meta Graph API (Instagram Business/Creator Reels)",
            ),
            ChannelStatusItem(
                platform="facebook",
                configured=not fb_missing,
                missing_env=fb_missing,
                note="Meta Graph API (Facebook Page Reels / Video)",
            ),
        ]
    )


async def _publish_youtube(
    payload: DirectPublishRequest,
    cfg: Settings,
) -> PlatformPublishResult:
    if not (cfg.youtube_client_id and cfg.youtube_client_secret and cfg.youtube_refresh_token):
        return PlatformPublishResult(
            platform="youtube",
            status="not_configured",
            message="Add YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_REFRESH_TOKEN in backend env.",
        )
    async with httpx.AsyncClient(timeout=180.0) as client:
        # 1. Exchange refresh token for short-lived access token.
        tok = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": cfg.youtube_client_id.strip(),
                "client_secret": cfg.youtube_client_secret.strip(),
                "refresh_token": cfg.youtube_refresh_token.strip(),
                "grant_type": "refresh_token",
            },
        )
        tok.raise_for_status()
        access_token = str(tok.json().get("access_token") or "")
        if not access_token:
            return PlatformPublishResult(
                platform="youtube",
                status="failed",
                message="Google OAuth token exchange returned no access_token.",
            )

        # 2. Download public MP4 bytes.
        vid_res = await client.get(payload.video_url, follow_redirects=True)
        vid_res.raise_for_status()
        video_bytes = vid_res.content

        # 3. Start resumable upload session.
        metadata: dict[str, Any] = {
            "snippet": {
                "title": payload.title[:100],
                "description": payload.description[:5000],
                "tags": [t.lstrip("#") for t in payload.tags[:15] if t.strip()],
                "categoryId": "1",  # Film & Animation
            },
            "status": {
                "privacyStatus": payload.privacy_status,
                "selfDeclaredMadeForKids": False,
            },
        }
        init_res = await client.post(
            "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json; charset=UTF-8",
                "X-Upload-Content-Length": str(len(video_bytes)),
                "X-Upload-Content-Type": "video/mp4",
            },
            json=metadata,
        )
        init_res.raise_for_status()
        upload_url = init_res.headers.get("Location")
        if not upload_url:
            return PlatformPublishResult(
                platform="youtube",
                status="failed",
                message="YouTube resumable upload did not return a Location header.",
            )

        # 4. Upload MP4 bytes.
        put_res = await client.put(
            upload_url,
            headers={"Content-Type": "video/mp4"},
            content=video_bytes,
        )
        put_res.raise_for_status()
        vid_id = str(put_res.json().get("id") or "")
        return PlatformPublishResult(
            platform="youtube",
            status="published",
            external_post_id=vid_id or None,
            external_post_url=f"https://www.youtube.com/watch?v={vid_id}" if vid_id else None,
            message="Uploaded to YouTube successfully.",
        )


async def _publish_instagram(
    payload: DirectPublishRequest,
    cfg: Settings,
) -> PlatformPublishResult:
    if not (cfg.meta_ig_user_id and cfg.meta_access_token):
        return PlatformPublishResult(
            platform="instagram",
            status="not_configured",
            message="Add META_IG_USER_ID and META_ACCESS_TOKEN in backend env.",
        )
    graph = f"https://graph.facebook.com/{cfg.meta_graph_version.strip('/') or 'v21.0'}"
    caption = "\n".join(
        part for part in [payload.title.strip(), payload.description.strip()] if part
    )[:2200]
    token = cfg.meta_access_token.strip()
    ig_id = cfg.meta_ig_user_id.strip()

    async with httpx.AsyncClient(timeout=120.0) as client:
        # 1. Create Reels container referencing public MP4 URL.
        create_res = await client.post(
            f"{graph}/{ig_id}/media",
            data={
                "media_type": "REELS",
                "video_url": payload.video_url,
                "caption": caption,
                "share_to_feed": "true" if payload.share_to_feed else "false",
                "access_token": token,
            },
        )
        create_res.raise_for_status()
        creation_id = str(create_res.json().get("id") or "")
        if not creation_id:
            return PlatformPublishResult(
                platform="instagram",
                status="failed",
                message="Instagram container creation returned no ID.",
            )

        # 2. Poll container processing status (up to ~60s).
        for _ in range(15):
            stat_res = await client.get(
                f"{graph}/{creation_id}",
                params={"fields": "status_code,status", "access_token": token},
            )
            stat_res.raise_for_status()
            code = str(stat_res.json().get("status_code") or "").upper()
            if code == "FINISHED":
                break
            if code in {"ERROR", "EXPIRED"}:
                return PlatformPublishResult(
                    platform="instagram",
                    status="failed",
                    message=f"Instagram video processing failed ({code}): {stat_res.json().get('status', '')}",
                )
            await asyncio.sleep(4)

        # 3. Publish container.
        pub_res = await client.post(
            f"{graph}/{ig_id}/media_publish",
            data={"creation_id": creation_id, "access_token": token},
        )
        pub_res.raise_for_status()
        media_id = str(pub_res.json().get("id") or "")
        permalink = None
        if media_id:
            try:
                p_res = await client.get(
                    f"{graph}/{media_id}",
                    params={"fields": "permalink", "access_token": token},
                )
                if p_res.status_code == 200:
                    permalink = p_res.json().get("permalink")
            except Exception:
                pass
        return PlatformPublishResult(
            platform="instagram",
            status="published",
            external_post_id=media_id or None,
            external_post_url=str(permalink) if permalink else None,
            message="Published Reel to Instagram successfully.",
        )


async def _publish_facebook(
    payload: DirectPublishRequest,
    cfg: Settings,
) -> PlatformPublishResult:
    fb_token = (cfg.meta_page_access_token or cfg.meta_access_token).strip()
    if not (cfg.meta_page_id and fb_token):
        return PlatformPublishResult(
            platform="facebook",
            status="not_configured",
            message="Add META_PAGE_ID and META_PAGE_ACCESS_TOKEN (or META_ACCESS_TOKEN) in backend env.",
        )
    graph = f"https://graph.facebook.com/{cfg.meta_graph_version.strip('/') or 'v21.0'}"
    page_id = cfg.meta_page_id.strip()
    async with httpx.AsyncClient(timeout=120.0) as client:
        res = await client.post(
            f"{graph}/{page_id}/videos",
            data={
                "file_url": payload.video_url,
                "title": payload.title[:100],
                "description": payload.description[:2200],
                "access_token": fb_token,
            },
        )
        res.raise_for_status()
        vid_id = str(res.json().get("id") or "")
        return PlatformPublishResult(
            platform="facebook",
            status="published",
            external_post_id=vid_id or None,
            external_post_url=f"https://www.facebook.com/{page_id}/videos/{vid_id}" if vid_id else None,
            message="Published video to Facebook Page successfully.",
        )


async def publish_video_to_platforms(
    payload: DirectPublishRequest,
    cfg: Settings = settings,
) -> DirectPublishResponse:
    """Publish a rendered public MP4 URL directly to selected platforms."""
    results: list[PlatformPublishResult] = []
    for platform in dict.fromkeys(payload.platforms):
        try:
            if platform == "youtube":
                results.append(await _publish_youtube(payload, cfg))
            elif platform == "instagram":
                results.append(await _publish_instagram(payload, cfg))
            elif platform == "facebook":
                results.append(await _publish_facebook(payload, cfg))
        except httpx.HTTPStatusError as exc:
            body = exc.response.text[:300]
            logger.warning("Direct publish to %s failed: HTTP %s %s", platform, exc.response.status_code, body)
            results.append(
                PlatformPublishResult(
                    platform=platform,
                    status="failed",
                    message=f"HTTP {exc.response.status_code}: {body}",
                )
            )
        except Exception as exc:
            logger.warning("Direct publish to %s failed: %s", platform, exc)
            results.append(
                PlatformPublishResult(
                    platform=platform,
                    status="failed",
                    message=str(exc)[:300],
                )
            )
    return DirectPublishResponse(story_id=payload.story_id, results=results)
