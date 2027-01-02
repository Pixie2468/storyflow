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
    app_env: str = Field(
        default_factory=lambda: "production" if os.getenv("VERCEL") == "1" else "development"
    )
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
    supabase_service_role_key: str = ""
    supabase_storage_bucket: str = "storyverse-media"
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

    # Image generation provider ("auto" prefers Agnes Image 2.5 Flash, else Cloudflare FLUX; "gemini" later)
    image_provider: str = "auto"
    agnes_image_model: str = "agnes-image-2.5-flash"
    cloudflare_account_id: str = ""
    cloudflare_api_token: str = ""
    cloudflare_image_model: str = "@cf/black-forest-labs/flux-1-schnell"
    cloudflare_edit_model: str = "@cf/black-forest-labs/flux-2-klein-4b"
    cloudflare_image_steps: int = Field(default=4, ge=1, le=8)
    gemini_image_model: str = "imagen-3.0-generate-002"
    image_timeout_seconds: float = Field(default=60.0, gt=0.0)

    # Audio / TTS provider ("sarvam", "edge" free Indian voices, "deepgram", "gemini")
    audio_provider: str = "edge"
    edge_tts_default_voice: str = "en-IN-PrabhatNeural"
    sarvam_api_key: str = ""
    sarvam_base_url: str = "https://api.sarvam.ai"
    sarvam_tts_model: str = "bulbul:v4-flash"
    sarvam_stt_model: str = "saaras:v4"
    sarvam_default_voice: str = "shubh_en_narration"
    deepgram_api_key: str = ""
    deepgram_tts_model: str = "aura-2-thalia-en"
    gemini_audio_model: str = "gemini-2.5-flash-preview-tts"

    # Direct Social Publishing (YouTube Data API v3 + Meta Graph API for Instagram Reels & Facebook Video)
    youtube_client_id: str = ""
    youtube_client_secret: str = ""
    youtube_refresh_token: str = ""
    meta_app_id: str = ""
    meta_app_secret: str = ""
    meta_access_token: str = ""
    meta_ig_user_id: str = ""
    meta_page_id: str = ""
    meta_page_access_token: str = ""
    meta_graph_version: str = "v21.0"
    frontend_app_url: str = "http://localhost:3000"

    # Security, Rate Limiting & Observability
    credentials_encryption_key: str = ""
    rate_limit_enabled: bool = True
    rate_limit_per_minute: int = Field(default=20, ge=1, le=600)
    sentry_dsn: str = ""

    # Transactional Email ("coss.com" via COSS_API_KEY, or "Resend" via RESEND_API_KEY)
    coss_api_key: str = ""
    coss_from_email: str = ""
    resend_api_key: str = ""
    resend_from_email: str = ""

    audio_timeout_seconds: float = Field(default=60.0, gt=0.0)
    audio_max_chars_per_chunk: int = Field(default=1800, ge=200, le=2000)

    # Ambience & Sound Effects ("procedural" built-in now, "elevenlabs" or "gemini" later)
    sfx_provider: str = "procedural"
    sfx_enabled_default: bool = True
    elevenlabs_api_key: str = ""
    # Default ambience bed volume to 0.0 so filtered-noise "radio static" stays off
    # until real recorded ambience (e.g. Freesound / ElevenLabs) is wired.
    sfx_ambience_volume: float = Field(default=0.0, ge=0.0, le=0.6)
    sfx_effect_volume: float = Field(default=0.65, ge=0.0, le=1.0)

    # Video generation:
    # - "auto": story-level lock (Agnes <=10 min -> ZSky AI -> Kaggle wan-1.3b -> FLUX motion clips)
    # - "agnes": Agnes AI free promo (agnes-video-2.5-flash, 720p, 4-12s clips, ~1 req/min)
    # - "zsky": ZSky AI (5s 720p + synced audio, via official MCP OAuth token OR REST API key)
    # - "selfhost_gpu": Kaggle/Colab Wan2.1-1.3B (headless outbound poll OR local ngrok)
    # - "gemini": Google AI Studio Veo (paid Creator Studio later)
    # - "flux_motion": Cloudflare FLUX animated motion clips
    video_provider: str = Field(default="auto")
    agnes_api_key: str = ""
    agnes_base_url: str = "https://apihub.agnes-ai.com/v1"
    agnes_video_model: str = "agnes-video-2.5-flash"
    agnes_min_interval_seconds: int = Field(default=62, ge=0, le=600)
    agnes_max_queue_wait_seconds: int = Field(default=600, ge=30, le=7200)
    agnes_timeout_seconds: float = Field(default=45.0, gt=0.0)
    # ZSky AI (free tier: unlimited 5s 720p clips with synced audio via MCP OAuth, OR paid REST API key)
    zsky_api_key: str = ""
    zsky_mcp_token: str = ""
    zsky_refresh_token: str = ""
    zsky_oauth_client_id: str = ""
    zsky_mcp_url: str = "https://zsky.ai/mcp"
    zsky_api_base_url: str = "https://zsky.ai/api"
    zsky_mode: str = "fast"
    zsky_min_interval_seconds: int = Field(default=5, ge=0, le=300)
    zsky_timeout_seconds: float = Field(default=45.0, gt=0.0)
    # Kaggle headless auto-starter (uses Kaggle REST API — works on Vercel too)
    kaggle_username: str = ""
    kaggle_key: str = ""
    kaggle_kernel_slug: str = ""  # e.g. "your-username/storyverse-gpu-worker"
    kaggle_auto_start: bool = True
    kaggle_start_cooldown_seconds: int = Field(default=300, ge=30, le=3600)
    gpu_worker_url: str = ""
    gpu_worker_secret: str = ""
    gpu_worker_model: str = "wan-1.3b-causvid"
    gpu_worker_timeout_seconds: float = Field(default=30.0, gt=0.0)
    # GitHub Actions CPU ffmpeg stitch offloader (keeps Kaggle strictly for GPU clips)
    github_stitch_token: str = ""
    github_stitch_repo: str = ""  # e.g. "Pixie2468/storyverse"
    github_stitch_workflow: str = "ffmpeg-stitch.yml"
    github_stitch_ref: str = "main"
    gemini_video_model: str = "veo-2.0-generate-001"

    # Media storage ("auto" -> Supabase when configured, else local disk in dev)
    media_storage_provider: str = "auto"
    media_public_base_url: str = ""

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
    def is_production(self) -> bool:
        """Return True on Vercel or when APP_ENV is set to production/prod."""
        return (
            os.getenv("VERCEL") == "1"
            or self.app_env.strip().lower() in {"prod", "production"}
        )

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
