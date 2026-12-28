"""Application settings loaded from environment variables."""

from __future__ import annotations

import json
import os
from functools import lru_cache
from typing import Annotated, Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from uuid import uuid4

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    """Central configuration backed by `.env` and environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Application
    app_name: str = "StoryFlow API"
    app_version: str = "0.1.0"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
    )
    cors_origin_regex: str = ""

    # Database
    database_url: str = "postgresql+asyncpg://postgres:password@localhost:5432/postgres"
    db_echo: bool = False
    auto_create_tables: bool = False
    db_use_null_pool: bool = Field(
        default_factory=lambda: os.getenv("VERCEL") == "1"
    )

    # Supabase Auth (Google OAuth + Anonymous Guest JWT verification)
    supabase_url: str = ""
    supabase_jwt_secret: str = ""
    auth_required: bool = True
    guest_max_stories: int = Field(default=2, ge=1)
    guest_max_jobs: int = Field(default=12, ge=1)

    # AI / LLM provider (LiteLLM-compatible)
    ai_provider: str = ""
    ai_provider_api_key: str = ""
    ai_model: str = ""
    ai_api_base: str = ""
    ai_temperature: float = Field(default=0.7, ge=0.0, le=2.0)
    ai_timeout_seconds: float = Field(default=90.0, gt=0.0)
    ai_max_retries: int = Field(default=2, ge=0, le=5)

    # Local static directory
    static_dir: str = ""

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: Any) -> Any:
        """Accept either a JSON array or a comma-separated string."""
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            if raw.startswith("["):
                return json.loads(raw)
            return [origin.strip() for origin in raw.split(",") if origin.strip()]
        return value

    def _split_database_url(self) -> tuple[str, dict[str, Any]]:
        """Normalize Postgres URLs for asyncpg and extract SSL connect_args."""
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+asyncpg://", 1)
        elif url.startswith("postgresql://"):
            url = url.replace("postgresql://", "postgresql+asyncpg://", 1)

        parts = urlsplit(url)
        query_items = parse_qsl(parts.query, keep_blank_values=True)
        filtered_items: list[tuple[str, str]] = []
        connect_args: dict[str, Any] = {}

        for key, val in query_items:
            lower_key = key.lower()
            if lower_key == "sslmode":
                if val.lower() not in {"disable", "allow", ""}:
                    connect_args["ssl"] = True
                continue
            if lower_key == "channel_binding":
                # asyncpg does not accept libpq's channel_binding parameter.
                continue
            if lower_key == "pgbouncer":
                # asyncpg does not accept pgbouncer query parameters.
                continue
            filtered_items.append((key, val))

        uses_pgbouncer = (
            self.db_use_null_pool
            or "pooler.supabase.com" in parts.netloc.lower()
            or parts.port == 6543
            or any(
                key.lower() == "pgbouncer" and val.lower() == "true"
                for key, val in query_items
            )
        )
        if uses_pgbouncer:
            # Required for Supabase PgBouncer transaction pooler + asyncpg.
            connect_args["statement_cache_size"] = 0
            connect_args["prepared_statement_cache_size"] = 0
            connect_args["prepared_statement_name_func"] = (
                lambda: f"__asyncpg_{uuid4().hex}__"
            )

        normalized = urlunsplit(
            (
                parts.scheme,
                parts.netloc,
                parts.path,
                urlencode(filtered_items),
                parts.fragment,
            )
        )
        return normalized, connect_args

    @property
    def async_database_url(self) -> str:
        """Return an asyncpg-compatible SQLAlchemy URL."""
        normalized, _ = self._split_database_url()
        return normalized

    @property
    def async_connect_args(self) -> dict[str, Any]:
        """Return connect_args derived from the configured DATABASE_URL."""
        _, connect_args = self._split_database_url()
        return connect_args

    @property
    def sync_database_url(self) -> str:
        """Return a synchronous PostgreSQL URL for tools such as Alembic."""
        url = self.database_url.strip()
        if url.startswith("postgresql+asyncpg://"):
            return url.replace("postgresql+asyncpg://", "postgresql://", 1)
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql://", 1)
        return url

    @property
    def resolved_llm_model(self) -> str:
        """Return a LiteLLM-formatted model string (e.g. `gemini/gemini-2.5-flash`)."""
        model = self.ai_model.strip()
        provider = self.ai_provider.strip()
        if not model:
            return ""
        if "/" in model or not provider:
            return model
        return f"{provider}/{model}"


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()


settings = get_settings()
