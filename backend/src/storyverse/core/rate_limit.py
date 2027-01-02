"""Lightweight zero-dependency sliding-window rate limiter for expensive endpoints."""

from __future__ import annotations

import time
from collections import defaultdict, deque
from collections.abc import Awaitable, Callable

from fastapi import Depends, HTTPException, Request, status

from storyverse.config import settings
from storyverse.core.auth import AuthenticatedUser, get_current_user

_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_MAX_TRACKED_KEYS = 4096


def reset_rate_limits() -> None:
    """Clear in-memory rate-limit counters (handy for unit tests)."""
    _BUCKETS.clear()


def _prune_if_needed(now: float, max_window: float = 3600.0) -> None:
    if len(_BUCKETS) <= _MAX_TRACKED_KEYS:
        return
    cutoff = now - max_window
    stale_keys = [k for k, dq in _BUCKETS.items() if not dq or dq[-1] < cutoff]
    for k in stale_keys:
        _BUCKETS.pop(k, None)


def check_rate_limit(key: str, *, max_requests: int, window_seconds: int) -> None:
    """Enforce ``max_requests`` per ``window_seconds`` for ``key``."""
    now = time.monotonic()
    _prune_if_needed(now, max(60.0, float(window_seconds)))
    bucket = _BUCKETS[key]
    cutoff = now - float(window_seconds)
    while bucket and bucket[0] <= cutoff:
        bucket.popleft()
    if len(bucket) >= max_requests:
        retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Too many requests. Please wait {retry_after}s before trying again."
            ),
            headers={"Retry-After": str(retry_after)},
        )
    bucket.append(now)


def rate_limit(
    *,
    scope: str,
    max_requests: int | None = None,
    window_seconds: int = 60,
) -> Callable[..., Awaitable[None]]:
    """Return a FastAPI dependency that rate-limits by authenticated user ID (or client IP)."""

    async def _dependency(
        request: Request,
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> None:
        if not settings.rate_limit_enabled:
            return
        limit = max_requests if max_requests is not None else settings.rate_limit_per_minute
        client_ip = request.client.host if request.client else "unknown"
        subject = user.sub or client_ip
        check_rate_limit(
            f"{scope}:{subject}",
            max_requests=limit,
            window_seconds=window_seconds,
        )

    return _dependency
