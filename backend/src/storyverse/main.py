"""FastAPI application factory and router mounting for StoryFlow."""

from __future__ import annotations

import logging
import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

import storyverse.db.models  # noqa: F401
from storyverse.config import settings
from storyverse.core.exceptions import register_exception_handlers
from storyverse.core.logging import configure_logging
from storyverse.db.session import create_tables, engine
from storyverse.integrations.storage import resolve_local_media_dir
from storyverse.modules.autopilot.router import router as autopilot_router
from storyverse.modules.characters.router import router as characters_router
from storyverse.modules.distribution.router import router as distribution_router
from storyverse.modules.jobs.router import router as jobs_router
from storyverse.modules.media.router import router as media_router
from storyverse.modules.scripts.router import router as scripts_router
from storyverse.modules.stories.router import router as stories_router

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
    """Manage application startup and shutdown lifecycle."""
    configure_logging(settings.log_level)
    if settings.auto_create_tables:
        logger.info("AUTO_CREATE_TABLES=true — ensuring database schema exists.")
        await create_tables()
    yield
    await engine.dispose()


def create_app() -> FastAPI:
    """Create and configure the StoryFlow FastAPI application."""
    if settings.sentry_dsn.strip():
        try:
            import sentry_sdk  # type: ignore[import-not-found]

            sentry_sdk.init(
                dsn=settings.sentry_dsn.strip(),
                environment=settings.app_env,
                traces_sample_rate=0.1,
            )
            logger.info("Sentry error tracking initialized.")
        except ImportError:
            logger.warning("SENTRY_DSN is set but sentry-sdk is not installed.")

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        debug=settings.debug,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_origin_regex=settings.cors_origin_regex or None,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)

    @app.get("/", tags=["Health"])
    async def root() -> dict[str, str]:
        return {
            "status": "ok",
            "service": settings.app_name,
            "version": settings.app_version,
            "docs": "/docs",
        }

    @app.get("/health", tags=["Health"])
    async def health_check() -> dict[str, str]:
        return {
            "status": "ok",
            "service": settings.app_name,
            "version": settings.app_version,
        }

    api_prefix = settings.api_v1_prefix.rstrip("/")
    app.include_router(autopilot_router, prefix=api_prefix)
    app.include_router(stories_router, prefix=api_prefix)
    app.include_router(scripts_router, prefix=api_prefix)
    app.include_router(characters_router, prefix=api_prefix)
    app.include_router(media_router, prefix=api_prefix)
    app.include_router(distribution_router, prefix=api_prefix)
    app.include_router(jobs_router, prefix=api_prefix)

    # Serve locally generated media files during development (Vercel uses Supabase Storage).
    # Wrap with explicit permissive CORS headers so HTML Canvas `crossOrigin="anonymous"`
    # can draw local images & decode local audio without tainting the export stream.
    if os.getenv("VERCEL") != "1":
        media_dir = resolve_local_media_dir(settings)
        media_dir.mkdir(parents=True, exist_ok=True)

        class _CORSMediaStaticFiles(StaticFiles):
            async def get_response(self, path: str, scope):  # type: ignore[override]
                response = await super().get_response(path, scope)
                response.headers["Access-Control-Allow-Origin"] = "*"
                response.headers["Access-Control-Allow-Methods"] = "GET, HEAD, OPTIONS"
                response.headers["Access-Control-Allow-Headers"] = "*"
                response.headers["Cross-Origin-Resource-Policy"] = "cross-origin"
                return response

        app.mount("/media", _CORSMediaStaticFiles(directory=str(media_dir)), name="media")

    return app


app = create_app()
