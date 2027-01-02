"""1-Click OAuth2 connect helpers for YouTube Data API v3 and Meta (Instagram / Facebook)."""

from __future__ import annotations

import hashlib
import logging
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.config import Settings, settings
from storyverse.core.crypto import encrypt_secret_dict
from storyverse.modules.distribution.models import SocialAccount, SocialPlatform

logger = logging.getLogger(__name__)

_STATE_TTL_MINUTES = 15


def _state_secret(cfg: Settings = settings) -> str:
    raw = (
        cfg.credentials_encryption_key.strip()
        or cfg.supabase_jwt_secret.strip()
        or cfg.gpu_worker_secret.strip()
        or "storyflow-dev-oauth-state-secret"
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def sign_oauth_state(
    *,
    owner_id: str,
    owner_email: str | None,
    platform: str,
    cfg: Settings = settings,
) -> str:
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": owner_id,
        "email": owner_email,
        "platform": platform,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=_STATE_TTL_MINUTES)).timestamp()),
    }
    return jwt.encode(payload, _state_secret(cfg), algorithm="HS256")


def verify_oauth_state(token: str, *, expected_platform: str, cfg: Settings = settings) -> dict[str, Any]:
    try:
        payload = jwt.decode(token, _state_secret(cfg), algorithms=["HS256"])
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=400, detail="OAuth session expired or invalid.") from exc
    if payload.get("platform") != expected_platform or not payload.get("sub"):
        raise HTTPException(status_code=400, detail="OAuth state mismatch.")
    return payload


def get_oauth_status(cfg: Settings = settings) -> dict[str, bool]:
    return {
        "youtube_oauth_ready": bool(
            cfg.youtube_client_id.strip() and cfg.youtube_client_secret.strip()
        ),
        "meta_oauth_ready": bool(
            cfg.meta_app_id.strip() and cfg.meta_app_secret.strip()
        ),
    }


def build_youtube_auth_url(
    *,
    redirect_uri: str,
    state: str,
    cfg: Settings = settings,
) -> str:
    if not (cfg.youtube_client_id.strip() and cfg.youtube_client_secret.strip()):
        raise HTTPException(
            status_code=503,
            detail="YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET are not configured on the backend.",
        )
    params = {
        "client_id": cfg.youtube_client_id.strip(),
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
        "access_type": "offline",
        "prompt": "consent",
        "state": state,
    }
    return f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}"


async def exchange_youtube_code_and_save(
    db: AsyncSession,
    *,
    code: str,
    redirect_uri: str,
    owner_id: str,
    owner_email: str | None,
    cfg: Settings = settings,
) -> SocialAccount:
    async with httpx.AsyncClient(timeout=30.0) as client:
        tok_res = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": cfg.youtube_client_id.strip(),
                "client_secret": cfg.youtube_client_secret.strip(),
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            },
        )
        tok_res.raise_for_status()
        tok_data = tok_res.json()
        access_token = str(tok_data.get("access_token") or "")
        refresh_token = str(tok_data.get("refresh_token") or "")
        if not refresh_token:
            raise HTTPException(
                status_code=400,
                detail="Google did not return a refresh token. Re-consent with prompt=consent.",
            )

        label = "YouTube Channel"
        handle = ""
        if access_token:
            ch_res = await client.get(
                "https://www.googleapis.com/youtube/v3/channels",
                params={"part": "snippet", "mine": "true"},
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if ch_res.status_code == 200:
                items = ch_res.json().get("items") or []
                if items:
                    snip = items[0].get("snippet") or {}
                    label = str(snip.get("title") or label)[:120]
                    handle = str(snip.get("customUrl") or "")[:120]

    creds = {
        "client_id": cfg.youtube_client_id.strip(),
        "client_secret": cfg.youtube_client_secret.strip(),
        "refresh_token": refresh_token,
    }
    account = SocialAccount(
        owner_id=owner_id,
        owner_email=owner_email,
        platform=SocialPlatform.YOUTUBE,
        label=label,
        handle=handle,
        credentials=encrypt_secret_dict(creds),
        use_env_defaults=False,
        is_active=True,
    )
    db.add(account)
    await db.commit()
    await db.refresh(account)
    return account


def build_meta_auth_url(
    *,
    redirect_uri: str,
    state: str,
    cfg: Settings = settings,
) -> str:
    if not (cfg.meta_app_id.strip() and cfg.meta_app_secret.strip()):
        raise HTTPException(
            status_code=503,
            detail="META_APP_ID and META_APP_SECRET are not configured on the backend.",
        )
    ver = cfg.meta_graph_version.strip("/") or "v21.0"
    params = {
        "client_id": cfg.meta_app_id.strip(),
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish",
        "state": state,
    }
    return f"https://www.facebook.com/{ver}/dialog/oauth?{urlencode(params)}"


async def exchange_meta_code_and_save(
    db: AsyncSession,
    *,
    code: str,
    redirect_uri: str,
    owner_id: str,
    owner_email: str | None,
    cfg: Settings = settings,
) -> list[SocialAccount]:
    ver = cfg.meta_graph_version.strip("/") or "v21.0"
    graph = f"https://graph.facebook.com/{ver}"
    created: list[SocialAccount] = []

    async with httpx.AsyncClient(timeout=30.0) as client:
        short_res = await client.get(
            f"{graph}/oauth/access_token",
            params={
                "client_id": cfg.meta_app_id.strip(),
                "client_secret": cfg.meta_app_secret.strip(),
                "redirect_uri": redirect_uri,
                "code": code,
            },
        )
        short_res.raise_for_status()
        short_tok = str(short_res.json().get("access_token") or "")
        if not short_tok:
            raise HTTPException(status_code=400, detail="Meta did not return an access token.")

        long_res = await client.get(
            f"{graph}/oauth/access_token",
            params={
                "grant_type": "fb_exchange_token",
                "client_id": cfg.meta_app_id.strip(),
                "client_secret": cfg.meta_app_secret.strip(),
                "fb_exchange_token": short_tok,
            },
        )
        long_tok = (
            str(long_res.json().get("access_token") or short_tok)
            if long_res.status_code == 200
            else short_tok
        )

        pages_res = await client.get(
            f"{graph}/me/accounts",
            params={
                "fields": "id,name,access_token,instagram_business_account{id,username}",
                "access_token": long_tok,
            },
        )
        pages_res.raise_for_status()
        pages = pages_res.json().get("data") or []

        for page in pages:
            page_id = str(page.get("id") or "").strip()
            page_name = str(page.get("name") or "Facebook Page").strip()[:120]
            page_tok = str(page.get("access_token") or long_tok).strip()
            if page_id:
                fb_acc = SocialAccount(
                    owner_id=owner_id,
                    owner_email=owner_email,
                    platform=SocialPlatform.FACEBOOK,
                    label=page_name,
                    handle=page_name,
                    credentials=encrypt_secret_dict(
                        {"page_id": page_id, "page_access_token": page_tok}
                    ),
                    use_env_defaults=False,
                    is_active=True,
                )
                db.add(fb_acc)
                created.append(fb_acc)

            ig = page.get("instagram_business_account") or {}
            ig_id = str(ig.get("id") or "").strip()
            ig_user = str(ig.get("username") or "").strip()
            if ig_id:
                ig_acc = SocialAccount(
                    owner_id=owner_id,
                    owner_email=owner_email,
                    platform=SocialPlatform.INSTAGRAM,
                    label=f"@{ig_user}" if ig_user else f"{page_name} IG",
                    handle=f"@{ig_user}" if ig_user else "",
                    credentials=encrypt_secret_dict(
                        {"ig_user_id": ig_id, "access_token": page_tok}
                    ),
                    use_env_defaults=False,
                    is_active=True,
                )
                db.add(ig_acc)
                created.append(ig_acc)

    if not created:
        raise HTTPException(
            status_code=400,
            detail="No Facebook Pages or linked Instagram Business accounts were found.",
        )

    await db.commit()
    for acc in created:
        await db.refresh(acc)
    return created
