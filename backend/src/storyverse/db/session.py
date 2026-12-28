"""Async SQLAlchemy engine, session factory, and FastAPI DB dependency."""

from __future__ import annotations

from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from storyverse.config import settings
from storyverse.db.base import Base

_engine_kwargs: dict[str, object] = {
    "echo": settings.db_echo,
    "connect_args": settings.async_connect_args,
}

if settings.db_use_null_pool:
    # Avoid lingering pooled connections on serverless platforms like Vercel.
    _engine_kwargs["poolclass"] = NullPool
else:
    _engine_kwargs["pool_pre_ping"] = True

engine = create_async_engine(settings.async_database_url, **_engine_kwargs)

# expire_on_commit=False prevents implicit lazy-loads after async commits.
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession]:
    """Yield an async database session with commit-on-success / rollback-on-error."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def create_tables() -> None:
    """Create all registered ORM tables safely across concurrent cold starts."""
    from sqlalchemy import text

    import storyverse.db.models  # noqa: F401

    # Advisory lock prevents simultaneous Vercel cold starts from racing on CREATE TABLE.
    async with engine.begin() as conn:
        await conn.execute(text("SELECT pg_advisory_xact_lock(84291037)"))
        await conn.run_sync(Base.metadata.create_all)
