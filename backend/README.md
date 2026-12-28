<div align="center">

# StoryFlow Backend

**Async FastAPI backend powering story generation, script studio workflows, character management, and background job orchestration.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Python 3.14+](https://img.shields.io/badge/Python-3.14%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.168%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.1%2B-D71F00?logo=sqlalchemy&logoColor=white)](https://www.sqlalchemy.org/)
[![LiteLLM](https://img.shields.io/badge/LiteLLM-1.115%2B-6E56CF)](https://docs.litellm.ai/)
[![uv](https://img.shields.io/badge/Package%20Manager-uv-DE5FE9?logo=uv&logoColor=white)](https://docs.astral.sh/uv/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-asyncpg-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?logo=vercel&logoColor=white)](https://vercel.com/)

[Features](#features) · [Project Structure](#project-structure) · [Getting Started](#getting-started) · [Environment Variables](#environment-variables) · [API Routes](#api-routes) · [Testing](#testing)

</div>

---

## Features

- **Async FastAPI Architecture** with lifespan-managed database initialization and graceful engine disposal.
- **Modular Domain Layout** separating stories, scripts, characters, jobs, productions, and distribution modules.
- **Provider-Agnostic LLM Integration** via LiteLLM with configurable temperature, retries, timeout, and custom API bases.
- **Supabase Auth Verification** supporting Google OAuth and anonymous guest JWTs (JWKS/ES256 and optional legacy HS256) with configurable guest quotas.
- **Serverless Postgres Support** with automatic `NullPool` selection when running on Vercel or behind PgBouncer.

## Project Structure

```text
backend/
├── api/
│   └── index.py                # Serverless entrypoint
├── src/storyverse/
│   ├── main.py                 # FastAPI app factory & router mounting
│   ├── config.py               # Pydantic settings management
│   ├── core/                   # Auth, logging, pagination, exceptions
│   ├── db/                     # Async SQLAlchemy base, models, session
│   ├── integrations/llm/       # LiteLLM client wrapper
│   └── modules/
│       ├── stories/            # Story creation & management
│       ├── scripts/            # Outlines, scripts, continuity validation
│       ├── characters/         # Character vault & profiles
│       ├── jobs/               # Background job tracking
│       ├── productions/        # Production studio module
│       └── distribution/       # Distribution module
├── supabase/
│   └── schema.sql              # Database schema & Row-Level Security policies
├── tests/unit/                 # Unit tests for config, pacing, continuity, LLM client
├── Dockerfile                  # Multi-stage Python 3.14 + uv container image
├── pyproject.toml              # Dependencies, build config, ty dev tool
└── vercel.json                 # Vercel serverless function config
```

## Getting Started

### Prerequisites

- Python `>=3.14`
- [uv](https://docs.astral.sh/uv/)
- PostgreSQL (local container or Supabase Postgres)

### Local Setup

1. Install dependencies from the `backend/` directory:

   ```bash
   cd backend
   uv sync
   ```

2. Create your environment file:

   ```bash
   cp .env.example .env
   ```

3. Configure `DATABASE_URL`, `SUPABASE_URL`, and your LiteLLM credentials in `.env`.

4. Start the development server:

   ```bash
   uv run fastapi dev src/storyverse/main.py
   ```

   Or with Uvicorn directly:

   ```bash
   uv run uvicorn storyverse.main:app --reload --host 0.0.0.0 --port 8001
   ```

5. Visit `http://localhost:8001/docs` for the interactive OpenAPI documentation or `http://localhost:8001/health` for the health check.

### Docker Build

```bash
docker build -t storyflow-backend .
docker run --env-file .env -p 8001:8000 storyflow-backend
```

## Environment Variables

| Variable | Description | Default |
| :--- | :--- | :--- |
| `DATABASE_URL` | Async Postgres URL (`postgresql+asyncpg://`, `postgresql://`, or `postgres://`) | `postgresql+asyncpg://postgres:password@localhost:5432/postgres` |
| `AUTO_CREATE_TABLES` | Automatically create tables on startup | `true` |
| `DB_USE_NULL_POOL` | Use SQLAlchemy `NullPool` (auto-enabled when `VERCEL=1`) | `false` |
| `SUPABASE_URL` | Supabase project URL for JWKS JWT verification | - |
| `SUPABASE_JWT_SECRET` | Optional legacy HS256 secret | - |
| `AUTH_REQUIRED` | Enforce authentication on API endpoints | `true` |
| `GUEST_MAX_STORIES` | Max stories allowed per anonymous guest | `2` |
| `GUEST_MAX_JOBS` | Max jobs allowed per anonymous guest | `12` |
| `APP_NAME` | Service display name | `StoryVerse API` |
| `DEBUG` | Enable FastAPI debug mode | `false` |
| `API_V1_PREFIX` | Base prefix for versioned API routes | `/api/v1` |
| `CORS_ORIGINS` | Allowed origins (JSON array or comma-separated) | `["http://localhost:3000","http://127.0.0.1:3000"]` |
| `CORS_ORIGIN_REGEX` | Optional regex for preview deployments | - |
| `LOG_LEVEL` | Application logging level | `INFO` |
| `AI_PROVIDER` | LiteLLM provider identifier | - |
| `AI_MODEL` | Model name for the selected provider | - |
| `AI_PROVIDER_API_KEY` | API key for the LLM provider | - |
| `AI_API_BASE` | Optional custom base URL for OpenAI-compatible endpoints | - |
| `AI_TEMPERATURE` | Sampling temperature | `0.7` |
| `AI_TIMEOUT_SECONDS` | Request timeout in seconds | `90` |
| `AI_MAX_RETRIES` | Retry count on transient LLM errors | `2` |
| `STATIC_DIR` | Optional directory for local static files | - |

See [.env.example](.env.example) for the complete template.

## API Routes

All versioned endpoints are mounted under `API_V1_PREFIX` (default `/api/v1`):

| Prefix / Path | Router | Purpose |
| :--- | :--- | :--- |
| `GET /` | Health | Service status, version, and docs link |
| `GET /health` | Health | Container and deployment health check |
| `/api/v1/stories` | `stories_router` | Idea generation, prompt enhancement, and story project CRUD |
| `/api/v1/stories/{story_id}` | `scripts_router` | Outline generation/approval, episodic scripts, SSE streaming, and continuity validation |
| `/api/v1/characters` | `characters_router` | Manage character vault entries and profiles |
| `/api/v1/jobs` | `jobs_router` | Track asynchronous generation jobs |

For database schema and Row-Level Security policies, refer to [supabase/schema.sql](supabase/schema.sql).

## Testing & Type Checking

Run unit tests:

```bash
uv run python -m unittest discover -s tests/unit
```

Run static type checking with `ty`:

```bash
uv run ty check
```

## Deployment

- **Docker Compose**: Managed from the root [docker-compose.yml](../docker-compose.yml), exposing container port `8000` on host port `8001`.
- **Vercel**: Configured via [vercel.json](vercel.json) with `src/storyverse/main.py` (`maxDuration: 60`).

## License

Licensed under the MIT License. See [../LICENSE](../LICENSE) for details.
