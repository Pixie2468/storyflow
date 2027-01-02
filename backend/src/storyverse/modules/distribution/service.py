"""Real multi-account publishing, scheduling, platform metadata, todos, cron & analytics."""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.config import Settings, settings
from storyverse.core.crypto import decrypt_secret_dict, encrypt_secret_dict
from storyverse.core.exceptions import DomainValidationError, NotFoundError
from storyverse.integrations.llm.base import LLMMessage, LLMProvider
from storyverse.modules.distribution.models import (
    PublishStatus,
    ReleaseItem,
    ReleaseTodo,
    SocialAccount,
    SocialPlatform,
    TodoPriority,
)
from storyverse.modules.distribution.schemas import (
    ChannelStatusItem,
    ChannelStatusResponse,
    CronPublishResult,
    DailyReleasePoint,
    DirectPublishRequest,
    DirectPublishResponse,
    FacebookMeta,
    GeneratedPlatformMetaResponse,
    InstagramMeta,
    PlatformAnalyticsItem,
    PlatformPublishResult,
    ReleaseAnalyticsResponse,
    ReleaseBatchScheduleRequest,
    ReleaseItemCreate,
    ReleaseItemUpdate,
    ReleaseTodoCreate,
    ReleaseTodoUpdate,
    SocialAccountCreate,
    SocialAccountResponse,
    SocialAccountUpdate,
    SocialChannelId,
    YouTubeMeta,
)
from storyverse.modules.stories import service as stories_service

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Credential helpers (per-account tokens OR env fallback)
# ---------------------------------------------------------------------------


def _env_yt_creds(cfg: Settings) -> tuple[str, str, str]:
    return (
        cfg.youtube_client_id.strip(),
        cfg.youtube_client_secret.strip(),
        cfg.youtube_refresh_token.strip(),
    )


def _env_ig_creds(cfg: Settings) -> tuple[str, str]:
    return cfg.meta_ig_user_id.strip(), cfg.meta_access_token.strip()


def _env_fb_creds(cfg: Settings) -> tuple[str, str]:
    return (
        cfg.meta_page_id.strip(),
        (cfg.meta_page_access_token or cfg.meta_access_token).strip(),
    )


def _account_has_own_creds(platform: SocialPlatform, creds: dict[str, Any] | None) -> bool:
    if not creds:
        return False
    if platform == SocialPlatform.YOUTUBE:
        return bool(
            str(creds.get("client_id") or "").strip()
            and str(creds.get("client_secret") or "").strip()
            and str(creds.get("refresh_token") or "").strip()
        )
    if platform == SocialPlatform.INSTAGRAM:
        return bool(
            str(creds.get("ig_user_id") or "").strip()
            and str(creds.get("access_token") or "").strip()
        )
    if platform == SocialPlatform.FACEBOOK:
        return bool(
            str(creds.get("page_id") or "").strip()
            and str(creds.get("page_access_token") or creds.get("access_token") or "").strip()
        )
    return False


def _env_configured_for(platform: SocialPlatform, cfg: Settings) -> bool:
    if platform == SocialPlatform.YOUTUBE:
        return all(_env_yt_creds(cfg))
    if platform == SocialPlatform.INSTAGRAM:
        return all(_env_ig_creds(cfg))
    if platform == SocialPlatform.FACEBOOK:
        return all(_env_fb_creds(cfg))
    return False


def serialize_account(account: SocialAccount, cfg: Settings = settings) -> SocialAccountResponse:
    decrypted = decrypt_secret_dict(account.credentials)
    own = _account_has_own_creds(account.platform, decrypted)
    env_ok = _env_configured_for(account.platform, cfg)
    if own:
        mode = "account_tokens"
        has_creds = True
    elif account.use_env_defaults and env_ok:
        mode = "env_defaults"
        has_creds = True
    else:
        mode = "missing"
        has_creds = False
    return SocialAccountResponse(
        id=account.id,
        platform=account.platform.value,  # type: ignore[arg-type]
        label=account.label,
        handle=account.handle,
        use_env_defaults=account.use_env_defaults,
        is_active=account.is_active,
        has_credentials=has_creds,
        credential_mode=mode,  # type: ignore[arg-type]
        created_at=account.created_at,
        updated_at=account.updated_at,
    )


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
                note="YouTube Data API v3 (Shorts / Video upload + custom thumbnail)",
            ),
            ChannelStatusItem(
                platform="instagram",
                configured=not ig_missing,
                missing_env=ig_missing,
                note="Meta Graph API (Instagram Reels + cover image + hashtags)",
            ),
            ChannelStatusItem(
                platform="facebook",
                configured=not fb_missing,
                missing_env=fb_missing,
                note="Meta Graph API (Facebook Page Reels / Video)",
            ),
        ]
    )


# ---------------------------------------------------------------------------
# Platform-specific uploaders (accept explicit creds + custom thumbnail/cover)
# ---------------------------------------------------------------------------


def _format_hashtags(tags: list[str], limit: int = 30) -> str:
    cleaned: list[str] = []
    for raw in tags:
        tok = str(raw or "").strip().lstrip("#").replace(" ", "")
        if tok and f"#{tok.lower()}" not in {c.lower() for c in cleaned}:
            cleaned.append(f"#{tok}")
        if len(cleaned) >= limit:
            break
    return " ".join(cleaned)


async def _upload_youtube_with_creds(
    *,
    client_id: str,
    client_secret: str,
    refresh_token: str,
    video_url: str,
    title: str,
    description: str,
    tags: list[str],
    category_id: str = "1",
    privacy_status: str = "public",
    made_for_kids: bool = False,
    is_short: bool = True,
    thumbnail_url: str | None = None,
) -> PlatformPublishResult:
    if not (client_id and client_secret and refresh_token):
        return PlatformPublishResult(
            platform="youtube",
            status="not_configured",
            message="Missing YouTube OAuth credentials on this account or backend env.",
        )

    final_desc = description.strip()
    if is_short and "#shorts" not in final_desc.lower():
        final_desc = f"{final_desc}\n\n#Shorts".strip()

    async with httpx.AsyncClient(timeout=180.0) as client:
        tok = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": client_id,
                "client_secret": client_secret,
                "refresh_token": refresh_token,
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

        vid_res = await client.get(video_url, follow_redirects=True)
        vid_res.raise_for_status()
        video_bytes = vid_res.content

        metadata: dict[str, Any] = {
            "snippet": {
                "title": title.strip()[:100] or "StoryFlow Video",
                "description": final_desc[:5000],
                "tags": [t.strip().lstrip("#") for t in tags[:15] if t.strip()],
                "categoryId": category_id or "1",
            },
            "status": {
                "privacyStatus": privacy_status if privacy_status in {"public", "unlisted", "private"} else "public",
                "selfDeclaredMadeForKids": bool(made_for_kids),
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

        put_res = await client.put(
            upload_url,
            headers={"Content-Type": "video/mp4"},
            content=video_bytes,
        )
        put_res.raise_for_status()
        vid_id = str(put_res.json().get("id") or "")

        thumb_note = ""
        if vid_id and thumbnail_url and thumbnail_url.startswith(("http://", "https://")):
            try:
                th_res = await client.get(thumbnail_url, follow_redirects=True)
                if th_res.status_code == 200 and th_res.content:
                    ct = th_res.headers.get("content-type", "image/jpeg").split(";", 1)[0].strip()
                    set_res = await client.post(
                        f"https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId={vid_id}",
                        headers={"Authorization": f"Bearer {access_token}", "Content-Type": ct or "image/jpeg"},
                        content=th_res.content,
                    )
                    if set_res.status_code < 300:
                        thumb_note = " + custom thumbnail"
            except Exception as th_exc:
                logger.warning("YouTube custom thumbnail upload failed for %s: %s", vid_id, th_exc)

        return PlatformPublishResult(
            platform="youtube",
            status="published",
            external_post_id=vid_id or None,
            external_post_url=f"https://www.youtube.com/watch?v={vid_id}" if vid_id else None,
            message=f"Uploaded to YouTube{thumb_note}.",
        )


async def _upload_instagram_with_creds(
    *,
    ig_user_id: str,
    access_token: str,
    video_url: str,
    caption: str,
    hashtags: list[str],
    share_to_feed: bool = True,
    cover_url: str | None = None,
    graph_version: str = "v21.0",
) -> PlatformPublishResult:
    if not (ig_user_id and access_token):
        return PlatformPublishResult(
            platform="instagram",
            status="not_configured",
            message="Missing Instagram User ID or Access Token on this account or backend env.",
        )

    hash_str = _format_hashtags(hashtags, limit=30)
    full_caption = f"{caption.strip()}\n\n{hash_str}".strip()[:2200] if hash_str else caption.strip()[:2200]
    graph = f"https://graph.facebook.com/{graph_version.strip('/') or 'v21.0'}"
    form: dict[str, str] = {
        "media_type": "REELS",
        "video_url": video_url,
        "caption": full_caption,
        "share_to_feed": "true" if share_to_feed else "false",
        "access_token": access_token,
    }
    if cover_url and cover_url.startswith(("http://", "https://")):
        form["cover_url"] = cover_url

    async with httpx.AsyncClient(timeout=120.0) as client:
        create_res = await client.post(f"{graph}/{ig_user_id}/media", data=form)
        create_res.raise_for_status()
        creation_id = str(create_res.json().get("id") or "")
        if not creation_id:
            return PlatformPublishResult(
                platform="instagram",
                status="failed",
                message="Instagram container creation returned no ID.",
            )

        for _ in range(15):
            stat_res = await client.get(
                f"{graph}/{creation_id}",
                params={"fields": "status_code,status", "access_token": access_token},
            )
            stat_res.raise_for_status()
            code = str(stat_res.json().get("status_code") or "").upper()
            if code == "FINISHED":
                break
            if code in {"ERROR", "EXPIRED"}:
                return PlatformPublishResult(
                    platform="instagram",
                    status="failed",
                    message=f"Instagram processing failed ({code}): {stat_res.json().get('status', '')}",
                )
            await asyncio.sleep(4)

        pub_res = await client.post(
            f"{graph}/{ig_user_id}/media_publish",
            data={"creation_id": creation_id, "access_token": access_token},
        )
        pub_res.raise_for_status()
        media_id = str(pub_res.json().get("id") or "")
        permalink = None
        if media_id:
            try:
                p_res = await client.get(
                    f"{graph}/{media_id}",
                    params={"fields": "permalink", "access_token": access_token},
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


async def _upload_facebook_with_creds(
    *,
    page_id: str,
    page_access_token: str,
    video_url: str,
    title: str,
    description: str,
    hashtags: list[str],
    graph_version: str = "v21.0",
) -> PlatformPublishResult:
    if not (page_id and page_access_token):
        return PlatformPublishResult(
            platform="facebook",
            status="not_configured",
            message="Missing Facebook Page ID or Access Token on this account or backend env.",
        )

    hash_str = _format_hashtags(hashtags, limit=15)
    full_desc = f"{description.strip()}\n\n{hash_str}".strip()[:2200] if hash_str else description.strip()[:2200]
    graph = f"https://graph.facebook.com/{graph_version.strip('/') or 'v21.0'}"
    async with httpx.AsyncClient(timeout=120.0) as client:
        res = await client.post(
            f"{graph}/{page_id}/videos",
            data={
                "file_url": video_url,
                "title": title.strip()[:100] or "StoryFlow Video",
                "description": full_desc,
                "access_token": page_access_token,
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
    """Publish a rendered public MP4 URL directly using global .env credentials."""
    results: list[PlatformPublishResult] = []
    for platform in dict.fromkeys(payload.platforms):
        try:
            if platform == "youtube":
                cid, csec, rtok = _env_yt_creds(cfg)
                results.append(
                    await _upload_youtube_with_creds(
                        client_id=cid,
                        client_secret=csec,
                        refresh_token=rtok,
                        video_url=payload.video_url,
                        title=payload.title,
                        description=payload.description,
                        tags=payload.tags,
                        privacy_status=payload.privacy_status,
                    )
                )
            elif platform == "instagram":
                ig_id, tok = _env_ig_creds(cfg)
                results.append(
                    await _upload_instagram_with_creds(
                        ig_user_id=ig_id,
                        access_token=tok,
                        video_url=payload.video_url,
                        caption=f"{payload.title}\n{payload.description}".strip(),
                        hashtags=payload.tags,
                        share_to_feed=payload.share_to_feed,
                        graph_version=cfg.meta_graph_version,
                    )
                )
            elif platform == "facebook":
                pid, ptok = _env_fb_creds(cfg)
                results.append(
                    await _upload_facebook_with_creds(
                        page_id=pid,
                        page_access_token=ptok,
                        video_url=payload.video_url,
                        title=payload.title,
                        description=payload.description,
                        hashtags=payload.tags,
                        graph_version=cfg.meta_graph_version,
                    )
                )
        except httpx.HTTPStatusError as exc:
            body = exc.response.text[:300]
            results.append(
                PlatformPublishResult(
                    platform=platform,
                    status="failed",
                    message=f"HTTP {exc.response.status_code}: {body}",
                )
            )
        except Exception as exc:
            results.append(
                PlatformPublishResult(
                    platform=platform,
                    status="failed",
                    message=str(exc)[:300],
                )
            )
    return DirectPublishResponse(story_id=payload.story_id, results=results)


# ---------------------------------------------------------------------------
# Multi-Account CRUD
# ---------------------------------------------------------------------------


async def list_accounts(
    db: AsyncSession,
    *,
    owner_id: str,
) -> list[SocialAccount]:
    stmt = (
        select(SocialAccount)
        .where(SocialAccount.owner_id == owner_id)
        .order_by(SocialAccount.platform.asc(), SocialAccount.created_at.desc())
    )
    return list((await db.execute(stmt)).scalars().all())


async def create_account(
    db: AsyncSession,
    *,
    owner_id: str,
    owner_email: str | None,
    payload: SocialAccountCreate,
) -> SocialAccount:
    cleaned_creds = (
        {k: v.strip() for k, v in payload.credentials.items() if isinstance(v, str) and v.strip()}
        if payload.credentials
        else None
    )
    account = SocialAccount(
        owner_id=owner_id,
        owner_email=owner_email,
        platform=SocialPlatform(payload.platform),
        label=payload.label.strip(),
        handle=payload.handle.strip(),
        credentials=encrypt_secret_dict(cleaned_creds) if cleaned_creds else None,
        use_env_defaults=payload.use_env_defaults or not cleaned_creds,
        is_active=payload.is_active,
    )
    db.add(account)
    await db.commit()
    await db.refresh(account)
    return account


async def update_account(
    db: AsyncSession,
    *,
    owner_id: str,
    account_id: uuid.UUID,
    payload: SocialAccountUpdate,
) -> SocialAccount:
    stmt = select(SocialAccount).where(
        SocialAccount.id == account_id,
        SocialAccount.owner_id == owner_id,
    )
    account = (await db.execute(stmt)).scalar_one_or_none()
    if account is None:
        raise NotFoundError("Social account not found.")
    data = payload.model_dump(exclude_unset=True)
    if "credentials" in data and data["credentials"] is not None:
        merged = decrypt_secret_dict(account.credentials)
        for k, v in data["credentials"].items():
            if isinstance(v, str) and v.strip():
                merged[k] = v.strip()
        account.credentials = encrypt_secret_dict(merged) if merged else None
        del data["credentials"]
    for k, v in data.items():
        setattr(account, k, v.strip() if isinstance(v, str) else v)
    await db.commit()
    await db.refresh(account)
    return account


async def delete_account(
    db: AsyncSession,
    *,
    owner_id: str,
    account_id: uuid.UUID,
) -> None:
    stmt = select(SocialAccount).where(
        SocialAccount.id == account_id,
        SocialAccount.owner_id == owner_id,
    )
    account = (await db.execute(stmt)).scalar_one_or_none()
    if account is None:
        raise NotFoundError("Social account not found.")
    await db.delete(account)
    await db.commit()


# ---------------------------------------------------------------------------
# AI Platform-Specific Metadata Generator (YT tags vs IG hashtags vs FB)
# ---------------------------------------------------------------------------


async def generate_platform_metadata(
    db: AsyncSession,
    *,
    llm: LLMProvider,
    owner_id: str,
    story_id: uuid.UUID,
    episode_number: int = 1,
) -> GeneratedPlatformMetaResponse:
    story = await stories_service.get_story(db, story_id, owner_id=owner_id)
    synopsis = (story.synopsis or story.enhanced_prompt or story.user_prompt or "").strip()[:1200]
    ep_note = (
        f"Episode {episode_number} of {story.episode_count}"
        if story.format.value == "episodic"
        else "Standalone story video"
    )
    messages = [
        LLMMessage(
            role="system",
            content=(
                f"You are a multi-platform video growth strategist writing in {story.language}. "
                "Generate DISTINCT, platform-native metadata tailored to each platform's algorithm:\n"
                "- youtube: SEO title (<=95 chars, include Ep N if episodic), detailed description with hook + CTA + #Shorts (if short), "
                "8-12 comma-style meta `tags` WITHOUT '#', category_id='1', privacy_status='public', made_for_kids=false, is_short=true.\n"
                "- instagram: Punchy conversational hook `caption` (<=1500 chars, NO hashtags inside caption), "
                "8-15 relevant `hashtags` (lowercase single words, no spaces), share_to_feed=true.\n"
                "- facebook: Friendly shareable `title` (<=95 chars), warm `description` (<=1500 chars), 4-6 `hashtags`."
            ),
        ),
        LLMMessage(
            role="user",
            content=(
                f"Title: {story.title}\nGenre: {story.genre.value}\nLanguage: {story.language}\n"
                f"Format: {ep_note}\nSynopsis:\n{synopsis}"
            ),
        ),
    ]
    generated = await llm.generate_structured(
        messages,
        response_model=GeneratedPlatformMetaResponse,
        temperature=0.65,
    )
    if story.thumbnail_url:
        generated.youtube.thumbnail_url = story.thumbnail_url
        generated.instagram.cover_url = story.thumbnail_url
    return generated


# ---------------------------------------------------------------------------
# Release Scheduling, Batch Drop, Publishing & Cron
# ---------------------------------------------------------------------------


def _with_ep_label(text: str, ep_num: int, total_selected: int) -> str:
    clean = (text or "").strip()
    if total_selected <= 1:
        return clean
    if f"ep {ep_num}" in clean.lower() or f"episode {ep_num}" in clean.lower():
        return clean
    return f"{clean} · Ep {ep_num}" if clean else f"Episode {ep_num}"


async def list_releases(
    db: AsyncSession,
    *,
    owner_id: str,
    story_id: uuid.UUID | None = None,
    month: str | None = None,
) -> list[ReleaseItem]:
    stmt = select(ReleaseItem).where(ReleaseItem.owner_id == owner_id)
    if story_id is not None:
        stmt = stmt.where(ReleaseItem.story_id == story_id)
    if month and len(month) == 7 and month[4] == "-":
        try:
            year = int(month[:4])
            mon = int(month[5:7])
            start = datetime(year, mon, 1, tzinfo=UTC) - timedelta(days=7)
            end = (
                datetime(year + 1, 1, 1, tzinfo=UTC)
                if mon == 12
                else datetime(year, mon + 1, 1, tzinfo=UTC)
            ) + timedelta(days=7)
            stmt = stmt.where(ReleaseItem.scheduled_at >= start, ReleaseItem.scheduled_at <= end)
        except ValueError:
            pass
    stmt = stmt.order_by(ReleaseItem.scheduled_at.asc())
    return list((await db.execute(stmt)).scalars().all())


async def create_release(
    db: AsyncSession,
    *,
    owner_id: str,
    owner_email: str | None,
    payload: ReleaseItemCreate,
) -> ReleaseItem:
    item = ReleaseItem(
        owner_id=owner_id,
        owner_email=owner_email,
        story_id=payload.story_id,
        episode_number=payload.episode_number,
        account_id=payload.account_id,
        platform=SocialPlatform(payload.platform),
        status=PublishStatus(payload.status),
        video_url=payload.video_url,
        thumbnail_url=payload.thumbnail_url,
        platform_meta=payload.platform_meta,
        scheduled_at=payload.scheduled_at,
        timezone=payload.timezone,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


async def create_batch_releases(
    db: AsyncSession,
    *,
    owner_id: str,
    owner_email: str | None,
    payload: ReleaseBatchScheduleRequest,
) -> list[ReleaseItem]:
    story = await stories_service.get_story(db, payload.story_id, owner_id=owner_id)
    target_targets: list[tuple[uuid.UUID | None, SocialPlatform]] = []

    if payload.account_ids:
        stmt = select(SocialAccount).where(
            SocialAccount.owner_id == owner_id,
            SocialAccount.id.in_(payload.account_ids),
        )
        accounts = list((await db.execute(stmt)).scalars().all())
        for acc in accounts:
            target_targets.append((acc.id, acc.platform))

    for plat_str in payload.platforms:
        plat = SocialPlatform(plat_str)
        if not any(aid is None and p == plat for aid, p in target_targets):
            target_targets.append((None, plat))

    if not target_targets:
        raise DomainValidationError("Pick at least one account or platform to schedule.")

    resolved_video = payload.video_url or story.video_url
    resolved_thumb = payload.thumbnail_url or story.thumbnail_url
    created: list[ReleaseItem] = []
    eps = list(dict.fromkeys(payload.episodes))

    for ep_idx, ep_num in enumerate(eps):
        drop_at = payload.start_at + timedelta(days=ep_idx * payload.interval_days)
        for account_id, plat in target_targets:
            if plat == SocialPlatform.YOUTUBE:
                yt = payload.youtube_meta or YouTubeMeta(title=story.title)
                meta = {
                    **yt.model_dump(),
                    "title": _with_ep_label(yt.title or story.title, ep_num, len(eps))[:100],
                    "thumbnail_url": yt.thumbnail_url or resolved_thumb,
                }
            elif plat == SocialPlatform.INSTAGRAM:
                ig = payload.instagram_meta or InstagramMeta(caption=story.title)
                meta = {
                    **ig.model_dump(),
                    "caption": _with_ep_label(ig.caption or story.title, ep_num, len(eps))[:2200],
                    "cover_url": ig.cover_url or resolved_thumb,
                }
            else:
                fb = payload.facebook_meta or FacebookMeta(title=story.title)
                meta = {
                    **fb.model_dump(),
                    "title": _with_ep_label(fb.title or story.title, ep_num, len(eps))[:100],
                }

            item = ReleaseItem(
                owner_id=owner_id,
                owner_email=owner_email,
                story_id=story.id,
                account_id=account_id,
                episode_number=ep_num,
                platform=plat,
                status=PublishStatus(payload.status),
                video_url=resolved_video,
                thumbnail_url=resolved_thumb,
                platform_meta=meta,
                scheduled_at=drop_at,
                timezone=payload.timezone,
            )
            db.add(item)
            created.append(item)

    await db.commit()
    for it in created:
        await db.refresh(it)
    return created


async def update_release(
    db: AsyncSession,
    *,
    owner_id: str,
    release_id: uuid.UUID,
    payload: ReleaseItemUpdate,
) -> ReleaseItem:
    stmt = select(ReleaseItem).where(
        ReleaseItem.id == release_id,
        ReleaseItem.owner_id == owner_id,
    )
    item = (await db.execute(stmt)).scalar_one_or_none()
    if item is None:
        raise NotFoundError("Scheduled release not found.")
    data = payload.model_dump(exclude_unset=True)
    if "status" in data and data["status"] is not None:
        item.status = PublishStatus(data.pop("status"))
    for k, v in data.items():
        setattr(item, k, v)
    await db.commit()
    await db.refresh(item)
    return item


async def delete_release(
    db: AsyncSession,
    *,
    owner_id: str,
    release_id: uuid.UUID,
) -> None:
    stmt = select(ReleaseItem).where(
        ReleaseItem.id == release_id,
        ReleaseItem.owner_id == owner_id,
    )
    item = (await db.execute(stmt)).scalar_one_or_none()
    if item is None:
        raise NotFoundError("Scheduled release not found.")
    await db.delete(item)
    await db.commit()


async def execute_release_publish(
    db: AsyncSession,
    item: ReleaseItem,
    cfg: Settings = settings,
) -> ReleaseItem:
    """Upload one ReleaseItem using its linked SocialAccount creds (or .env defaults)."""
    video_url = (item.video_url or "").strip()
    if not video_url and item.story_id is not None:
        story = await db.get(
            stories_service.Story, item.story_id
        )
        if story and story.video_url:
            video_url = story.video_url
            item.video_url = video_url

    if not video_url:
        item.status = PublishStatus.FAILED
        item.error_message = "No rendered MP4 video URL attached to this release yet."
        await db.commit()
        return item

    account: SocialAccount | None = None
    if item.account_id is not None:
        account = await db.get(SocialAccount, item.account_id)

    creds = decrypt_secret_dict(account.credentials) if account else {}
    allow_env = (account is None) or account.use_env_defaults
    meta = dict(item.platform_meta or {})

    item.status = PublishStatus.UPLOADING
    await db.commit()

    try:
        if item.platform == SocialPlatform.YOUTUBE:
            cid = str(creds.get("client_id") or "") or (cfg.youtube_client_id.strip() if allow_env else "")
            csec = str(creds.get("client_secret") or "") or (cfg.youtube_client_secret.strip() if allow_env else "")
            rtok = str(creds.get("refresh_token") or "") or (cfg.youtube_refresh_token.strip() if allow_env else "")
            res = await _upload_youtube_with_creds(
                client_id=cid,
                client_secret=csec,
                refresh_token=rtok,
                video_url=video_url,
                title=str(meta.get("title") or "StoryFlow Video"),
                description=str(meta.get("description") or ""),
                tags=list(meta.get("tags") or []),
                category_id=str(meta.get("category_id") or "1"),
                privacy_status=str(meta.get("privacy_status") or "public"),
                made_for_kids=bool(meta.get("made_for_kids", False)),
                is_short=bool(meta.get("is_short", True)),
                thumbnail_url=str(meta.get("thumbnail_url") or item.thumbnail_url or "") or None,
            )
        elif item.platform == SocialPlatform.INSTAGRAM:
            ig_id = str(creds.get("ig_user_id") or "") or (cfg.meta_ig_user_id.strip() if allow_env else "")
            tok = str(creds.get("access_token") or "") or (cfg.meta_access_token.strip() if allow_env else "")
            res = await _upload_instagram_with_creds(
                ig_user_id=ig_id,
                access_token=tok,
                video_url=video_url,
                caption=str(meta.get("caption") or meta.get("description") or meta.get("title") or ""),
                hashtags=list(meta.get("hashtags") or meta.get("tags") or []),
                share_to_feed=bool(meta.get("share_to_feed", True)),
                cover_url=str(meta.get("cover_url") or item.thumbnail_url or "") or None,
                graph_version=cfg.meta_graph_version,
            )
        else:
            pid = str(creds.get("page_id") or "") or (cfg.meta_page_id.strip() if allow_env else "")
            ptok = (
                str(creds.get("page_access_token") or creds.get("access_token") or "")
                or ((cfg.meta_page_access_token or cfg.meta_access_token).strip() if allow_env else "")
            )
            res = await _upload_facebook_with_creds(
                page_id=pid,
                page_access_token=ptok,
                video_url=video_url,
                title=str(meta.get("title") or "StoryFlow Video"),
                description=str(meta.get("description") or ""),
                hashtags=list(meta.get("hashtags") or meta.get("tags") or []),
                graph_version=cfg.meta_graph_version,
            )
    except Exception as exc:
        item.status = PublishStatus.FAILED
        item.error_message = str(exc)[:500]
        await db.commit()
        await db.refresh(item)
        return item

    if res.status == "published":
        item.status = PublishStatus.PUBLISHED
        item.published_at = datetime.now(UTC)
        item.external_post_id = res.external_post_id
        item.external_post_url = res.external_post_url
        item.error_message = None
    else:
        item.status = PublishStatus.FAILED
        item.error_message = res.message[:500]

    await db.commit()
    await db.refresh(item)
    return item


async def publish_due_releases(
    db: AsyncSession,
    cfg: Settings = settings,
    *,
    limit: int = 10,
) -> CronPublishResult:
    """Cron worker: publish every scheduled ReleaseItem whose `scheduled_at <= now()`."""
    now = datetime.now(UTC)
    stmt = (
        select(ReleaseItem)
        .where(
            ReleaseItem.status == PublishStatus.SCHEDULED,
            ReleaseItem.scheduled_at <= now,
        )
        .order_by(ReleaseItem.scheduled_at.asc())
        .limit(limit)
    )
    due = list((await db.execute(stmt)).scalars().all())
    published = 0
    failed = 0
    outcomes: list[dict[str, Any]] = []
    for item in due:
        updated = await execute_release_publish(db, item, cfg)
        if updated.status == PublishStatus.PUBLISHED:
            published += 1
        else:
            failed += 1
        outcomes.append(
            {
                "id": str(updated.id),
                "platform": updated.platform.value,
                "status": updated.status.value,
                "url": updated.external_post_url,
                "error": updated.error_message,
            }
        )
    return CronPublishResult(
        processed=len(due),
        published=published,
        failed=failed,
        results=outcomes,
    )


# ---------------------------------------------------------------------------
# Release To-Do CRUD
# ---------------------------------------------------------------------------


async def list_todos(db: AsyncSession, *, owner_id: str) -> list[ReleaseTodo]:
    stmt = (
        select(ReleaseTodo)
        .where(ReleaseTodo.owner_id == owner_id)
        .order_by(ReleaseTodo.completed.asc(), ReleaseTodo.due_date.asc().nullslast(), ReleaseTodo.created_at.desc())
    )
    return list((await db.execute(stmt)).scalars().all())


async def create_todo(
    db: AsyncSession,
    *,
    owner_id: str,
    payload: ReleaseTodoCreate,
) -> ReleaseTodo:
    todo = ReleaseTodo(
        owner_id=owner_id,
        story_id=payload.story_id,
        title=payload.title.strip(),
        notes=payload.notes.strip() if payload.notes else None,
        due_date=payload.due_date.strip() if payload.due_date else None,
        priority=TodoPriority(payload.priority),
        completed=False,
    )
    db.add(todo)
    await db.commit()
    await db.refresh(todo)
    return todo


async def update_todo(
    db: AsyncSession,
    *,
    owner_id: str,
    todo_id: uuid.UUID,
    payload: ReleaseTodoUpdate,
) -> ReleaseTodo:
    stmt = select(ReleaseTodo).where(
        ReleaseTodo.id == todo_id,
        ReleaseTodo.owner_id == owner_id,
    )
    todo = (await db.execute(stmt)).scalar_one_or_none()
    if todo is None:
        raise NotFoundError("To-do item not found.")
    data = payload.model_dump(exclude_unset=True)
    if "priority" in data and data["priority"] is not None:
        todo.priority = TodoPriority(data.pop("priority"))
    for k, v in data.items():
        setattr(todo, k, v.strip() if isinstance(v, str) else v)
    await db.commit()
    await db.refresh(todo)
    return todo


async def delete_todo(
    db: AsyncSession,
    *,
    owner_id: str,
    todo_id: uuid.UUID,
) -> None:
    stmt = select(ReleaseTodo).where(
        ReleaseTodo.id == todo_id,
        ReleaseTodo.owner_id == owner_id,
    )
    todo = (await db.execute(stmt)).scalar_one_or_none()
    if todo is None:
        raise NotFoundError("To-do item not found.")
    await db.delete(todo)
    await db.commit()


# ---------------------------------------------------------------------------
# Analytics Aggregation & Live Platform Metrics Sync
# ---------------------------------------------------------------------------


async def get_release_analytics(
    db: AsyncSession,
    *,
    owner_id: str,
) -> ReleaseAnalyticsResponse:
    items = list(
        (
            await db.execute(
                select(ReleaseItem).where(ReleaseItem.owner_id == owner_id)
            )
        )
        .scalars()
        .all()
    )
    accounts = await list_accounts(db, owner_id=owner_id)
    todos = await list_todos(db, owner_id=owner_id)

    scheduled_count = sum(1 for i in items if i.status == PublishStatus.SCHEDULED)
    published_count = sum(1 for i in items if i.status == PublishStatus.PUBLISHED)
    failed_count = sum(1 for i in items if i.status == PublishStatus.FAILED)
    draft_count = sum(1 for i in items if i.status == PublishStatus.DRAFT)
    open_todos = sum(1 for t in todos if not t.completed)
    completed_todos = sum(1 for t in todos if t.completed)

    total_views = 0
    total_likes = 0
    total_comments = 0

    plat_map: dict[SocialChannelId, PlatformAnalyticsItem] = {
        "youtube": PlatformAnalyticsItem(platform="youtube"),
        "instagram": PlatformAnalyticsItem(platform="instagram"),
        "facebook": PlatformAnalyticsItem(platform="facebook"),
    }
    for acc in accounts:
        key: SocialChannelId = acc.platform.value  # type: ignore[assignment]
        if key in plat_map:
            plat_map[key].accounts += 1

    for it in items:
        key = it.platform.value  # type: ignore[assignment]
        bucket = plat_map.get(key)
        if bucket:
            if it.status == PublishStatus.SCHEDULED:
                bucket.scheduled += 1
            elif it.status == PublishStatus.PUBLISHED:
                bucket.published += 1
            elif it.status == PublishStatus.FAILED:
                bucket.failed += 1
        m = it.metrics or {}
        v = int(m.get("views") or 0)
        lk = int(m.get("likes") or 0)
        cm = int(m.get("comments") or 0)
        total_views += v
        total_likes += lk
        total_comments += cm
        if bucket:
            bucket.views += v
            bucket.likes += lk
            bucket.comments += cm

    # 14-day rolling weekly window (past 6 days -> today -> next 7 days).
    today = datetime.now(UTC).date()
    day_buckets: dict[str, DailyReleasePoint] = {}
    daily_order: list[str] = []
    for offset in range(-6, 8):
        d = today + timedelta(days=offset)
        iso = d.isoformat()
        daily_order.append(iso)
        day_buckets[iso] = DailyReleasePoint(
            date=iso,
            label=d.strftime("%a %d"),
        )
    for it in items:
        iso = it.scheduled_at.astimezone(UTC).date().isoformat()
        if iso in day_buckets:
            if it.status == PublishStatus.PUBLISHED:
                day_buckets[iso].published += 1
            elif it.status == PublishStatus.FAILED:
                day_buckets[iso].failed += 1
            elif it.status == PublishStatus.SCHEDULED:
                day_buckets[iso].scheduled += 1
    for t in todos:
        if t.due_date and t.due_date in day_buckets and not t.completed:
            day_buckets[t.due_date].todos_due += 1

    return ReleaseAnalyticsResponse(
        total_releases=len(items),
        scheduled_count=scheduled_count,
        published_count=published_count,
        failed_count=failed_count,
        draft_count=draft_count,
        accounts_count=len(accounts),
        open_todos=open_todos,
        completed_todos=completed_todos,
        total_views=total_views,
        total_likes=total_likes,
        total_comments=total_comments,
        daily_progress=[day_buckets[iso] for iso in daily_order],
        by_platform=[plat_map["youtube"], plat_map["instagram"], plat_map["facebook"]],
    )


async def sync_live_metrics(
    db: AsyncSession,
    *,
    owner_id: str,
    cfg: Settings = settings,
) -> int:
    """Pull real views/likes/comments from YouTube & Meta APIs for published releases."""
    stmt = select(ReleaseItem).where(
        ReleaseItem.owner_id == owner_id,
        ReleaseItem.status == PublishStatus.PUBLISHED,
        ReleaseItem.external_post_id.is_not(None),
    )
    published_items = list((await db.execute(stmt)).scalars().all())
    synced = 0
    now_iso = datetime.now(UTC).isoformat()

    async with httpx.AsyncClient(timeout=25.0) as client:
        for it in published_items:
            post_id = (it.external_post_id or "").strip()
            if not post_id:
                continue
            account = await db.get(SocialAccount, it.account_id) if it.account_id else None
            creds = decrypt_secret_dict(account.credentials) if account else {}
            allow_env = (account is None) or account.use_env_defaults

            try:
                if it.platform == SocialPlatform.YOUTUBE:
                    cid = str(creds.get("client_id") or "") or (cfg.youtube_client_id.strip() if allow_env else "")
                    csec = str(creds.get("client_secret") or "") or (cfg.youtube_client_secret.strip() if allow_env else "")
                    rtok = str(creds.get("refresh_token") or "") or (cfg.youtube_refresh_token.strip() if allow_env else "")
                    if not (cid and csec and rtok):
                        continue
                    tok_res = await client.post(
                        "https://oauth2.googleapis.com/token",
                        data={
                            "client_id": cid,
                            "client_secret": csec,
                            "refresh_token": rtok,
                            "grant_type": "refresh_token",
                        },
                    )
                    if tok_res.status_code != 200:
                        continue
                    access_token = str(tok_res.json().get("access_token") or "")
                    stat_res = await client.get(
                        "https://www.googleapis.com/youtube/v3/videos",
                        params={"part": "statistics", "id": post_id},
                        headers={"Authorization": f"Bearer {access_token}"},
                    )
                    if stat_res.status_code == 200:
                        items_arr = stat_res.json().get("items") or []
                        if items_arr:
                            st = items_arr[0].get("statistics") or {}
                            it.metrics = {
                                "views": int(st.get("viewCount") or 0),
                                "likes": int(st.get("likeCount") or 0),
                                "comments": int(st.get("commentCount") or 0),
                                "synced_at": now_iso,
                            }
                            synced += 1
                elif it.platform == SocialPlatform.INSTAGRAM:
                    tok = str(creds.get("access_token") or "") or (cfg.meta_access_token.strip() if allow_env else "")
                    if not tok:
                        continue
                    graph = f"https://graph.facebook.com/{cfg.meta_graph_version.strip('/') or 'v21.0'}"
                    ig_res = await client.get(
                        f"{graph}/{post_id}",
                        params={"fields": "like_count,comments_count", "access_token": tok},
                    )
                    if ig_res.status_code == 200:
                        body = ig_res.json()
                        views = int((it.metrics or {}).get("views") or 0)
                        ins = await client.get(
                            f"{graph}/{post_id}/insights",
                            params={"metric": "plays,reach", "access_token": tok},
                        )
                        if ins.status_code == 200:
                            for entry in ins.json().get("data") or []:
                                if entry.get("name") in {"plays", "reach"}:
                                    vals = entry.get("values") or []
                                    if vals:
                                        views = max(views, int(vals[0].get("value") or 0))
                        it.metrics = {
                            "views": views,
                            "likes": int(body.get("like_count") or 0),
                            "comments": int(body.get("comments_count") or 0),
                            "synced_at": now_iso,
                        }
                        synced += 1
                elif it.platform == SocialPlatform.FACEBOOK:
                    tok = (
                        str(creds.get("page_access_token") or creds.get("access_token") or "")
                        or ((cfg.meta_page_access_token or cfg.meta_access_token).strip() if allow_env else "")
                    )
                    if not tok:
                        continue
                    graph = f"https://graph.facebook.com/{cfg.meta_graph_version.strip('/') or 'v21.0'}"
                    fb_res = await client.get(
                        f"{graph}/{post_id}",
                        params={"fields": "views,likes.summary(true),comments.summary(true)", "access_token": tok},
                    )
                    if fb_res.status_code == 200:
                        body = fb_res.json()
                        it.metrics = {
                            "views": int(body.get("views") or 0),
                            "likes": int(((body.get("likes") or {}).get("summary") or {}).get("total_count") or 0),
                            "comments": int(((body.get("comments") or {}).get("summary") or {}).get("total_count") or 0),
                            "synced_at": now_iso,
                        }
                        synced += 1
            except Exception as exc:
                logger.warning("Metric sync failed for release %s: %s", it.id, exc)

    if synced:
        await db.commit()
    return synced
