"""Database-backed GPU worker heartbeat state (survives serverless cold starts)."""

from __future__ import annotations

import inspect
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import DateTime, Integer, String, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from storyverse.db.base import Base

UNIFIED_WORKER_KEY = "unified"


class WorkerState(Base):
    """Stores the latest outbound heartbeat from Kaggle / Colab GPU workers."""

    __tablename__ = "worker_state"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    gpu_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    model: Mapped[str | None] = mapped_column(String(160), nullable=True)
    queue_size: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_heartbeat_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )


async def save_worker_heartbeat(
    db: AsyncSession,
    *,
    gpu_name: str,
    model: str,
    queue_size: int,
    key: str = UNIFIED_WORKER_KEY,
) -> dict[str, Any]:
    """Upsert worker heartbeat timestamp into Postgres (serving both 2D and 3D)."""
    now = datetime.now(UTC)
    existing = await db.get(WorkerState, key)
    if existing is None:
        existing = WorkerState(
            key=key,
            gpu_name=gpu_name[:200],
            model=model[:160],
            queue_size=max(0, int(queue_size)),
            last_heartbeat_at=now,
            updated_at=now,
        )
        db.add(existing)
    else:
        existing.gpu_name = gpu_name[:200]
        existing.model = model[:160]
        existing.queue_size = max(0, int(queue_size))
        existing.last_heartbeat_at = now
        existing.updated_at = now
    await db.flush()
    return {
        "at": now.isoformat(),
        "gpu_name": existing.gpu_name,
        "model": existing.model,
        "queue_size": existing.queue_size,
    }


async def load_worker_heartbeat(
    db: AsyncSession,
    *,
    key: str = UNIFIED_WORKER_KEY,
) -> dict[str, Any] | None:
    """Load the latest persisted worker heartbeat dict from Postgres."""
    res = await db.execute(select(WorkerState).where(WorkerState.key == key))
    row = res.scalar_one_or_none()
    if inspect.iscoroutine(row):
        row.close()
        return None
    if row is None:
        return None
    dt = getattr(row, "last_heartbeat_at", None)
    if not isinstance(dt, datetime):
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return {
        "at": dt.isoformat(),
        "gpu_name": getattr(row, "gpu_name", None),
        "model": getattr(row, "model", None),
        "queue_size": int(getattr(row, "queue_size", 0) or 0),
    }
