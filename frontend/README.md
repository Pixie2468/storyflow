<div align="center">

# StoryFlow Frontend

**Next.js 16 web interface for creating stories, editing scripts, managing characters, building storyboards, and scheduling video distribution.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Bun](https://img.shields.io/badge/Bun-1.x-000000?logo=bun&logoColor=white)](https://bun.sh/)
[![Supabase SSR](https://img.shields.io/badge/Supabase-SSR-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?logo=vercel&logoColor=white)](https://vercel.com/)

[Features](#features) · [Routes](#routes) · [Project Structure](#project-structure) · [Getting Started](#getting-started) · [Environment Variables](#environment-variables) · [Scripts](#scripts)

</div>

---

## Features

- **App Router Workspace** covering the full prompt-to-video lifecycle from idea creation to social distribution.
- **Supabase SSR Authentication** with OAuth callback handling and session-aware API requests.
- **Command Palette & Shell** for fast navigation across projects, studios, and templates.
- **Script & Asset Export** utilities built into the client workspace.
- **Responsive Styling & Motion** powered by Tailwind CSS v4 and `motion`.

## Routes

| Route | Description |
| :--- | :--- |
| `/` | Dashboard home and active workspace overview |
| `/login` | Sign in with Supabase Auth or continue as guest |
| `/auth/callback` | OAuth callback route handler |
| `/projects` | Browse and manage story projects |
| `/templates` | Reusable story and production templates |
| `/story-creation` | Story idea, prompt enhancement, genre, and format setup |
| `/script-studio` | Outline review, episodic script editing, and continuity checks |
| `/character-vault` | Character profiles, avatars, and project-scoped casts |
| `/production-studio` | Video metadata, style selection, storyboard review, and generation |
| `/distribution` | Direct uploads, batch publishing, and weekly scheduling |

## Project Structure

```text
frontend/
├── app/
│   ├── auth/callback/route.ts    # Supabase OAuth callback handler
│   ├── components/
│   │   ├── views/                # Page-level view components
│   │   ├── app-shell.tsx         # Persistent navigation shell
│   │   ├── auth-provider.tsx     # Client auth state provider
│   │   ├── command-palette.tsx   # Quick-navigation command palette
│   │   └── ...                   # Shared UI primitives & modals
│   ├── context/                  # Global StoryFlow React context
│   ├── data/seed.ts              # Default seed data
│   ├── utils/
│   │   ├── api.ts                # Backend API client
│   │   ├── export.ts             # Export helpers
│   │   └── supabase/             # Browser & server Supabase clients
│   ├── globals.css               # Tailwind CSS v4 entry
│   └── layout.tsx                # Root layout
├── public/                       # Static assets
├── Dockerfile                    # Multi-stage Bun standalone container build
├── next.config.ts                # Next.js configuration
├── package.json                  # Dependencies and scripts
└── vercel.json                   # Vercel deployment config
```

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) `1.x`
- Running StoryFlow backend API (default `http://localhost:8001`)
- Supabase project credentials

### Local Setup

1. Install dependencies from the `frontend/` directory:

   ```bash
   cd frontend
   bun install --frozen-lockfile
   ```

2. Create your local environment file:

   ```bash
   cp .env.example .env.local
   ```

3. Fill in your backend URL and Supabase credentials in `.env.local`.

4. Start the development server:

   ```bash
   bun run dev
   ```

5. Open `http://localhost:3000` in your browser.

### Docker Build

```bash
docker build --build-arg NEXT_PUBLIC_API_BASE_URL=http://localhost:8001 -t storyflow-frontend .
docker run -p 3000:3000 storyflow-frontend
```

## Environment Variables

| Variable | Description | Default |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_BASE_URL` | Base URL of the StoryFlow FastAPI backend | `http://localhost:8001` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | - |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anon key | - |

See [.env.example](.env.example) for the template.

## Scripts

| Command | Description |
| :--- | :--- |
| `bun run dev` | Start the Next.js development server |
| `bun run build` | Build the production bundle |
| `bun run start` | Serve the production build |
| `bun run typecheck` | Run `next typegen` and TypeScript type checking (`tsc --noEmit`) |

## Deployment

- **Docker Compose**: Managed from the root [docker-compose.yml](../docker-compose.yml), serving the standalone Next.js build via Bun on port `3000`.
- **Vercel**: Configured via [vercel.json](vercel.json) using Bun `1.x` with `bun install --frozen-lockfile` and `bun run build`.

## License

Licensed under the MIT License. See [../LICENSE](../LICENSE) for details.
