<div align="center">

# StoryFlow

**An AI prompt-to-video workspace for story creation, episodic scripting, character management, storyboarding, and video production.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.14+](https://img.shields.io/badge/Python-3.14%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.168%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Bun](https://img.shields.io/badge/Bun-1.x-000000?logo=bun&logoColor=white)](https://bun.sh/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-19-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20DB-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)

[Overview](#overview) · [Features](#features) · [Architecture](#architecture) · [Quick Start](#quick-start) · [Documentation](#documentation) · [License](#license)

</div>

---

## Overview

StoryFlow turns a single keyword or prompt into a structured, episodic production pipeline. It pairs a **FastAPI + SQLAlchemy + LiteLLM** backend with a **Next.js 16 + React 19 + Tailwind CSS v4** frontend, backed by **PostgreSQL** and **Supabase Auth**.

## Features

| Stage | Capabilities |
| :--- | :--- |
| **Story Creation** | Generate story ideas from keywords or prompts with AI prompt enhancement. Supports 15 genres (Fantasy, Sci-Fi, Informational, Educational, Promotional, Action, Adventure, Romance, Comedy, RomCom, Horror, Mystery, Thriller, Drama, Historical), single or episodic formats, configurable episode counts, and duration presets (1–3, 3–5, 5–10, 10–12 mins, or custom). |
| **Script Studio** | Generate outlines (synopsis, main plots, sub-plots) with user approval gates. Produce duration-paced episodic scripts with continuity validation, optional customizable follow CTAs excluded from continuity context, and export to PDF, TXT, or DOCX. |
| **Character Vault** | Store user-uploaded character profiles, generate AI characters (single, multiple, or hybrid casts) and AI avatars for faceless videos, organized per project. |
| **Production Studio** | Import scripts from Script Studio or directly from users. Configure aspect ratio (16:9, 9:16, 1:1) and visual style (3D Animation, 2D Animation, Real Person). Review and download storyboards (PNG, JPG, JPEG) and generate lip-synced episodic videos with continuity. |
| **Distribution Centre** | Publish single videos, batch-upload episodes, or schedule weekly recurring uploads to YouTube, Instagram, and Facebook. |

## Workflow

```text
Create Story -> Story Creation -> Script Studio (Outline & Script Export)
    -> Production Studio (Metadata & Preferences) -> Character Vault
    -> Production Studio (Storyboard & Video Generation)
    -> Distribution Centre (Direct, Batch, or Scheduled Publishing)
```

Users can exit at any milestone after downloading their script/synopsis, storyboard frames, or rendered videos.

## Architecture

```text
storyflow/
├── backend/              # FastAPI API, SQLAlchemy async ORM, LiteLLM client, Supabase schema
├── frontend/             # Next.js 16 App Router UI, Tailwind CSS v4, Supabase SSR auth
├── docs/                 # Architecture, flowchart, and use-case HTML diagrams
├── docker-compose.yml    # Full-stack local orchestration (PostgreSQL, backend, frontend)
└── LICENSE               # MIT License
```

| Service | Port | Documentation |
| :--- | :--- | :--- |
| **Frontend** (`Next.js`) | `http://localhost:3000` | [frontend/README.md](frontend/README.md) |
| **Backend** (`FastAPI`) | `http://localhost:8001` | [backend/README.md](backend/README.md) |
| **API Docs** (`Swagger`) | `http://localhost:8001/docs` | Auto-generated OpenAPI spec |
| **Database** (`PostgreSQL`) | `localhost:5432` | [backend/supabase/schema.sql](backend/supabase/schema.sql) |

## Quick Start

### Option 1: Docker Compose

1. Clone the repository and configure environment files:

   ```bash
   git clone https://github.com/Pixie2468/storyflow.git
   cd storyflow
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   ```

2. Update `backend/.env` with your `SUPABASE_URL` and LiteLLM provider credentials (`AI_PROVIDER`, `AI_MODEL`, `AI_PROVIDER_API_KEY`).

3. Start PostgreSQL, backend, and frontend:

   ```bash
   docker compose up --build
   ```

4. Open `http://localhost:3000` for the app and `http://localhost:8001/health` to verify the API.

### Option 2: Run Services Locally

Start the backend and frontend individually by following their setup guides:

- Backend setup: [backend/README.md](backend/README.md)
- Frontend setup: [frontend/README.md](frontend/README.md)

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js 16, React 19, TypeScript 5.9, Tailwind CSS v4, Motion, Supabase SSR, Bun |
| **Backend** | Python 3.14+, FastAPI, SQLAlchemy (async), asyncpg, Pydantic Settings, LiteLLM, PyJWT, uv |
| **Data & Auth** | PostgreSQL 19 (or Supabase Postgres with PgBouncer & RLS), Supabase Auth (Google OAuth & anonymous guests) |
| **Deployment** | Docker Compose, Vercel (`backend/vercel.json`, `frontend/vercel.json`) |

## Documentation

Interactive architecture diagrams are available in `docs/`:

- [Backend Architecture](docs/storyverse-backend-architecture.html)
- [Backend Flowchart](docs/storyverse-backend-flowchart.html)
- [Use Case Diagram](docs/storyverse-use-case.html)

## Contributing

Contributions are welcome. Please open an issue first to discuss major changes, keep pull requests focused, and ensure type checks and unit tests pass before submitting.

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
