"""FastAPI routes for Release Control Center (multi-account, calendar, scheduler, todos, analytics)."""

from __future__ import annotations

import hmac
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from storyverse.config import settings
from storyverse.core.auth import CurrentUser
from storyverse.core.exceptions import NotFoundError
from storyverse.db.session import get_db
from storyverse.integrations.llm.base import LLMProvider
from storyverse.integrations.llm.litellm_client import get_llm_provider
from storyverse.modules.distribution import oauth as oauth_service
from storyverse.modules.distribution import service
from storyverse.modules.distribution.models import ReleaseItem
from storyverse.modules.distribution.schemas import (
    ChannelStatusResponse,
    CronPublishResult,
    DirectPublishRequest,
    DirectPublishResponse,
    GeneratedPlatformMetaResponse,
    GeneratePlatformMetaRequest,
    ReleaseAnalyticsResponse,
    ReleaseBatchScheduleRequest,
    ReleaseItemCreate,
    ReleaseItemResponse,
    ReleaseItemUpdate,
    ReleaseTodoCreate,
    ReleaseTodoResponse,
    ReleaseTodoUpdate,
    SocialAccountCreate,
    SocialAccountResponse,
    SocialAccountUpdate,
)

router = APIRouter(prefix="/distribution", tags=["Distribution"])


def _verify_worker_secret(authorization: str | None = Header(default=None)) -> None:
    expected = settings.gpu_worker_secret.strip()
    if not expected:
        raise HTTPException(status_code=503, detail="GPU_WORKER_SECRET is not configured.")
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token.")
    provided = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid Bearer token.")


# ---------------------------------------------------------------------------
# Direct publish (existing Board compatibility)
# ---------------------------------------------------------------------------


@router.get("/channels/status", response_model=ChannelStatusResponse)
async def get_channel_status_endpoint(_: CurrentUser) -> ChannelStatusResponse:
    return service.get_channels_status()


@router.post("/publish", response_model=DirectPublishResponse)
async def publish_video_endpoint(
    payload: DirectPublishRequest,
    _: CurrentUser,
) -> DirectPublishResponse:
    return await service.publish_video_to_platforms(payload)


# ---------------------------------------------------------------------------
# 1-Click OAuth Connect (YouTube + Meta Instagram/Facebook)
# ---------------------------------------------------------------------------


@router.get("/oauth/status")
async def get_oauth_status_endpoint(_: CurrentUser) -> dict[str, bool]:
    """Tell the UI whether 1-click OAuth apps are configured on the backend."""
    return oauth_service.get_oauth_status()


@router.post("/oauth/youtube/start")
async def oauth_youtube_start_endpoint(
    request: Request,
    user: CurrentUser,
) -> dict[str, str]:
    redirect_uri = str(request.url_for("oauth_youtube_callback_endpoint"))
    state = oauth_service.sign_oauth_state(
        owner_id=user.sub,
        owner_email=user.email,
        platform="youtube",
    )
    url = oauth_service.build_youtube_auth_url(redirect_uri=redirect_uri, state=state)
    return {"auth_url": url}


@router.get("/oauth/youtube/callback", name="oauth_youtube_callback_endpoint")
async def oauth_youtube_callback_endpoint(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> RedirectResponse:
    dest = f"{settings.frontend_app_url.rstrip('/')}/distribution?tab=accounts"
    if error or not code or not state:
        return RedirectResponse(f"{dest}&oauth_error={error or 'missing_code'}")
    try:
        payload = oauth_service.verify_oauth_state(state, expected_platform="youtube")
        redirect_uri = str(request.url_for("oauth_youtube_callback_endpoint"))
        await oauth_service.exchange_youtube_code_and_save(
            db,
            code=code,
            redirect_uri=redirect_uri,
            owner_id=str(payload["sub"]),
            owner_email=payload.get("email"),
        )
        return RedirectResponse(f"{dest}&connected=youtube")
    except Exception:
        return RedirectResponse(f"{dest}&oauth_error=youtube_failed")


@router.post("/oauth/meta/start")
async def oauth_meta_start_endpoint(
    request: Request,
    user: CurrentUser,
) -> dict[str, str]:
    redirect_uri = str(request.url_for("oauth_meta_callback_endpoint"))
    state = oauth_service.sign_oauth_state(
        owner_id=user.sub,
        owner_email=user.email,
        platform="meta",
    )
    url = oauth_service.build_meta_auth_url(redirect_uri=redirect_uri, state=state)
    return {"auth_url": url}


@router.get("/oauth/meta/callback", name="oauth_meta_callback_endpoint")
async def oauth_meta_callback_endpoint(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> RedirectResponse:
    dest = f"{settings.frontend_app_url.rstrip('/')}/distribution?tab=accounts"
    if error or not code or not state:
        return RedirectResponse(f"{dest}&oauth_error={error or 'missing_code'}")
    try:
        payload = oauth_service.verify_oauth_state(state, expected_platform="meta")
        redirect_uri = str(request.url_for("oauth_meta_callback_endpoint"))
        await oauth_service.exchange_meta_code_and_save(
            db,
            code=code,
            redirect_uri=redirect_uri,
            owner_id=str(payload["sub"]),
            owner_email=payload.get("email"),
        )
        return RedirectResponse(f"{dest}&connected=meta")
    except Exception:
        return RedirectResponse(f"{dest}&oauth_error=meta_failed")


# ---------------------------------------------------------------------------
# Multi-Account Manager
# ---------------------------------------------------------------------------


@router.get("/accounts", response_model=list[SocialAccountResponse])
async def list_accounts_endpoint(
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[SocialAccountResponse]:
    rows = await service.list_accounts(db, owner_id=user.sub)
    return [service.serialize_account(r) for r in rows]


@router.post(
    "/accounts",
    response_model=SocialAccountResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_account_endpoint(
    payload: SocialAccountCreate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SocialAccountResponse:
    row = await service.create_account(
        db,
        owner_id=user.sub,
        owner_email=user.email,
        payload=payload,
    )
    return service.serialize_account(row)


@router.patch("/accounts/{account_id}", response_model=SocialAccountResponse)
async def update_account_endpoint(
    account_id: uuid.UUID,
    payload: SocialAccountUpdate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SocialAccountResponse:
    row = await service.update_account(
        db,
        owner_id=user.sub,
        account_id=account_id,
        payload=payload,
    )
    return service.serialize_account(row)


@router.delete("/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account_endpoint(
    account_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    await service.delete_account(db, owner_id=user.sub, account_id=account_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Platform-Specific AI Metadata Generator
# ---------------------------------------------------------------------------


@router.post(
    "/releases/generate-meta",
    response_model=GeneratedPlatformMetaResponse,
)
async def generate_platform_meta_endpoint(
    payload: GeneratePlatformMetaRequest,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    llm: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> GeneratedPlatformMetaResponse:
    return await service.generate_platform_metadata(
        db,
        llm=llm,
        owner_id=user.sub,
        story_id=payload.story_id,
        episode_number=payload.episode_number,
    )


# ---------------------------------------------------------------------------
# Scheduled Releases & Calendar
# ---------------------------------------------------------------------------


@router.get("/releases", response_model=list[ReleaseItemResponse])
async def list_releases_endpoint(
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
    story_id: Annotated[uuid.UUID | None, Query()] = None,
    month: Annotated[str | None, Query()] = None,
) -> list[ReleaseItemResponse]:
    rows = await service.list_releases(
        db,
        owner_id=user.sub,
        story_id=story_id,
        month=month,
    )
    return [ReleaseItemResponse.model_validate(r) for r in rows]


@router.post(
    "/releases",
    response_model=ReleaseItemResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_release_endpoint(
    payload: ReleaseItemCreate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReleaseItemResponse:
    row = await service.create_release(
        db,
        owner_id=user.sub,
        owner_email=user.email,
        payload=payload,
    )
    return ReleaseItemResponse.model_validate(row)


@router.post(
    "/releases/batch",
    response_model=list[ReleaseItemResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_batch_releases_endpoint(
    payload: ReleaseBatchScheduleRequest,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[ReleaseItemResponse]:
    rows = await service.create_batch_releases(
        db,
        owner_id=user.sub,
        owner_email=user.email,
        payload=payload,
    )
    return [ReleaseItemResponse.model_validate(r) for r in rows]


@router.patch("/releases/{release_id}", response_model=ReleaseItemResponse)
async def update_release_endpoint(
    release_id: uuid.UUID,
    payload: ReleaseItemUpdate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReleaseItemResponse:
    row = await service.update_release(
        db,
        owner_id=user.sub,
        release_id=release_id,
        payload=payload,
    )
    return ReleaseItemResponse.model_validate(row)


@router.delete("/releases/{release_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_release_endpoint(
    release_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    await service.delete_release(db, owner_id=user.sub, release_id=release_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/releases/{release_id}/publish-now", response_model=ReleaseItemResponse)
async def publish_release_now_endpoint(
    release_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReleaseItemResponse:
    stmt = select(ReleaseItem).where(
        ReleaseItem.id == release_id,
        ReleaseItem.owner_id == user.sub,
    )
    item = (await db.execute(stmt)).scalar_one_or_none()
    if item is None:
        raise NotFoundError("Scheduled release not found.")
    updated = await service.execute_release_publish(db, item)
    return ReleaseItemResponse.model_validate(updated)


@router.post("/cron/publish-due", response_model=CronPublishResult)
async def cron_publish_due_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[None, Depends(_verify_worker_secret)],
) -> CronPublishResult:
    """Auto-publish all due scheduled releases (trigger via Vercel Cron / GitHub Actions)."""
    return await service.publish_due_releases(db)


# ---------------------------------------------------------------------------
# Release To-Do Checklist
# ---------------------------------------------------------------------------


@router.get("/todos", response_model=list[ReleaseTodoResponse])
async def list_todos_endpoint(
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[ReleaseTodoResponse]:
    rows = await service.list_todos(db, owner_id=user.sub)
    return [ReleaseTodoResponse.model_validate(r) for r in rows]


@router.post(
    "/todos",
    response_model=ReleaseTodoResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_todo_endpoint(
    payload: ReleaseTodoCreate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReleaseTodoResponse:
    row = await service.create_todo(db, owner_id=user.sub, payload=payload)
    return ReleaseTodoResponse.model_validate(row)


@router.patch("/todos/{todo_id}", response_model=ReleaseTodoResponse)
async def update_todo_endpoint(
    todo_id: uuid.UUID,
    payload: ReleaseTodoUpdate,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReleaseTodoResponse:
    row = await service.update_todo(
        db,
        owner_id=user.sub,
        todo_id=todo_id,
        payload=payload,
    )
    return ReleaseTodoResponse.model_validate(row)


@router.delete("/todos/{todo_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_todo_endpoint(
    todo_id: uuid.UUID,
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    await service.delete_todo(db, owner_id=user.sub, todo_id=todo_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Analytics Dashboard & Live Stats Sync
# ---------------------------------------------------------------------------


@router.get("/analytics", response_model=ReleaseAnalyticsResponse)
async def get_release_analytics_endpoint(
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReleaseAnalyticsResponse:
    return await service.get_release_analytics(db, owner_id=user.sub)


@router.post("/analytics/sync")
async def sync_release_analytics_endpoint(
    user: CurrentUser,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, int]:
    synced = await service.sync_live_metrics(db, owner_id=user.sub)
    return {"synced_count": synced}
