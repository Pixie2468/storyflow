"""Supabase JWT authentication dependency (Google OAuth + Anonymous Guest)."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated, Any

import jwt
from fastapi import Depends, Header, status
from jwt import PyJWKClient

from storyverse.config import settings
from storyverse.core.exceptions import AppError

logger = logging.getLogger(__name__)


class AuthenticationError(AppError):
    status_code = status.HTTP_401_UNAUTHORIZED
    error_code = "unauthorized"


class GuestLimitError(AppError):
    status_code = status.HTTP_403_FORBIDDEN
    error_code = "guest_limit_reached"


@dataclass(frozen=True, slots=True)
class AuthenticatedUser:
    """Verified user identity extracted from a Supabase access token."""

    sub: str
    email: str | None = None
    is_anonymous: bool = False


@lru_cache(maxsize=4)
def _get_jwk_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(jwks_url, cache_keys=True)


def verify_supabase_token(token: str) -> AuthenticatedUser:
    """Verify a Supabase JWT using JWKS (ES256/RS256) or legacy HS256 secret."""
    try:
        header = jwt.get_unverified_header(token)
    except jwt.InvalidTokenError as exc:
        raise AuthenticationError("Invalid authorization token header.") from exc

    alg = str(header.get("alg", "")).upper()
    claims: dict[str, Any]

    try:
        if alg == "HS256":
            secret = settings.supabase_jwt_secret.strip()
            if not secret:
                raise AuthenticationError(
                    "SUPABASE_JWT_SECRET is required to verify HS256 tokens."
                )
            claims = jwt.decode(
                token,
                secret,
                algorithms=["HS256"],
                audience="authenticated",
            )
        elif alg in {"ES256", "RS256"}:
            supabase_url = settings.supabase_url.strip().rstrip("/")
            if not supabase_url:
                raise AuthenticationError(
                    "SUPABASE_URL is required to verify asymmetric Supabase tokens."
                )
            jwks_url = f"{supabase_url}/auth/v1/.well-known/jwks.json"
            signing_key = _get_jwk_client(jwks_url).get_signing_key_from_jwt(token)
            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                audience="authenticated",
            )
        else:
            raise AuthenticationError(f"Unsupported token signing algorithm: {alg}")
    except AuthenticationError:
        raise
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Session expired. Please sign in again.") from exc
    except Exception as exc:
        logger.warning("Supabase JWT verification failed: %s", exc)
        raise AuthenticationError("Invalid or expired session token.") from exc

    sub = str(claims.get("sub") or "").strip()
    if not sub:
        raise AuthenticationError("Authentication token is missing user subject (sub).")

    raw_email = str(claims.get("email") or "").strip().lower()
    email = raw_email or None
    is_anonymous = bool(claims.get("is_anonymous", False)) or email is None

    return AuthenticatedUser(sub=sub, email=email, is_anonymous=is_anonymous)


async def get_current_user(
    authorization: Annotated[str | None, Header()] = None,
) -> AuthenticatedUser:
    """FastAPI dependency returning the verified Supabase user (Google or Guest)."""
    if not settings.auth_required:
        return AuthenticatedUser(
            sub="local-dev",
            email="dev@local.storyverse",
            is_anonymous=False,
        )

    if not authorization or not authorization.lower().startswith("bearer "):
        raise AuthenticationError(
            "Authentication required. Continue as guest or sign in with Google."
        )

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise AuthenticationError("Missing bearer access token.")

    return verify_supabase_token(token)


CurrentUser = Annotated[AuthenticatedUser, Depends(get_current_user)]
