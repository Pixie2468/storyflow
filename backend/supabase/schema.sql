-- Story Flow fresh database setup for Supabase PostgreSQL.
-- Supports Google OAuth users AND Anonymous Guest users linked by `owner_id` (Supabase `sub` UUID).
-- Run this in: Supabase Dashboard -> SQL Editor -> New query
-- Tables are also auto-created on backend boot when AUTO_CREATE_TABLES=true.

-- Migrate existing databases cleanly to owner_id + owner_email
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS owner_id VARCHAR(128);
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS owner_email VARCHAR(320);
CREATE INDEX IF NOT EXISTS ix_stories_owner_id ON public.stories (owner_id);
CREATE INDEX IF NOT EXISTS ix_stories_owner_email ON public.stories (owner_email);

ALTER TABLE IF EXISTS public.characters ADD COLUMN IF NOT EXISTS owner_id VARCHAR(128);
ALTER TABLE IF EXISTS public.characters ADD COLUMN IF NOT EXISTS owner_email VARCHAR(320);
CREATE INDEX IF NOT EXISTS ix_characters_owner_id ON public.characters (owner_id);
CREATE INDEX IF NOT EXISTS ix_characters_owner_email ON public.characters (owner_email);

ALTER TABLE IF EXISTS public.generation_jobs ADD COLUMN IF NOT EXISTS owner_id VARCHAR(128);
ALTER TABLE IF EXISTS public.generation_jobs ADD COLUMN IF NOT EXISTS owner_email VARCHAR(320);
CREATE INDEX IF NOT EXISTS ix_generation_jobs_owner_id ON public.generation_jobs (owner_id);
CREATE INDEX IF NOT EXISTS ix_generation_jobs_owner_email ON public.generation_jobs (owner_email);

-- Media generation columns (story thumbnail, full-story audio, per-episode audio)
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS thumbnail_url VARCHAR(1024);
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS thumbnail_prompt TEXT;
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS audio_url VARCHAR(1024);
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS audio_duration_seconds DOUBLE PRECISION;
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS audio_voice VARCHAR(128);
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS audio_timeline JSONB;
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS media_mode VARCHAR(16) NOT NULL DEFAULT 'voice';
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS comic_reel_plan JSONB;
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS video_reel_plan JSONB;
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS autopilot_plan JSONB;
ALTER TABLE IF EXISTS public.stories ADD COLUMN IF NOT EXISTS video_url VARCHAR(1024);

ALTER TABLE IF EXISTS public.episodes ADD COLUMN IF NOT EXISTS audio_url VARCHAR(1024);
ALTER TABLE IF EXISTS public.episodes ADD COLUMN IF NOT EXISTS audio_duration_seconds DOUBLE PRECISION;
ALTER TABLE IF EXISTS public.episodes ADD COLUMN IF NOT EXISTS audio_timeline JSONB;

-- Allow new media job types on existing generation_jobs tables created with a CHECK constraint.
ALTER TABLE IF EXISTS public.generation_jobs DROP CONSTRAINT IF EXISTS jobtype;
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'generation_jobs'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%job_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.generation_jobs DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;
ALTER TABLE IF EXISTS public.generation_jobs
  ADD CONSTRAINT ck_generation_jobs_job_type CHECK (
    job_type IN (
      'idea_generation',
      'prompt_enhancement',
      'outline_generation',
      'script_generation',
      'continuity_check',
      'character_generation',
      'thumbnail_generation',
      'audio_generation',
      'storyboard_generation',
      'video_generation',
      'script_export',
      'social_upload'
    )
  );

-- Supabase Storage bucket for generated images & audio (public read, backend service_role write)
INSERT INTO storage.buckets (id, name, public)
VALUES ('storyverse-media', 'storyverse-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "storyverse_media_public_read" ON storage.objects;
CREATE POLICY "storyverse_media_public_read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'storyverse-media');

-- Enable Row Level Security on all 8 public tables.
-- Data access in Story Flow goes through FastAPI (which verifies Supabase JWTs
-- and connects via DATABASE_URL as the database owner role). These RLS policies
-- and minimal grants also lock down direct PostgREST access per owner.
-- Note: Supabase Anonymous Sign-In users receive the `authenticated` role (with
-- `is_anonymous = true` in the JWT) and a UUID `auth.uid()` stored in `owner_id`.
ALTER TABLE IF EXISTS public.stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.productions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.production_characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storyboard_frames ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.generation_jobs ENABLE ROW LEVEL SECURITY;

-- Remove direct table access from unauthenticated `anon` PostgREST callers.
REVOKE ALL ON TABLE
  public.stories,
  public.episodes,
  public.characters,
  public.productions,
  public.production_characters,
  public.storyboard_frames,
  public.publications,
  public.generation_jobs
FROM anon, public;

-- Keep `authenticated` grants strictly to DML (no TRUNCATE/TRIGGER/REFERENCES).
REVOKE ALL ON TABLE
  public.stories,
  public.episodes,
  public.characters,
  public.productions,
  public.production_characters,
  public.storyboard_frames,
  public.publications,
  public.generation_jobs
FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.stories,
  public.episodes,
  public.characters,
  public.productions,
  public.production_characters,
  public.storyboard_frames,
  public.publications,
  public.generation_jobs
TO authenticated;

-- 1. stories (direct owner_id check)
DROP POLICY IF EXISTS "stories_owner_all" ON public.stories;
CREATE POLICY "stories_owner_all" ON public.stories
  FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())::text)
  WITH CHECK (owner_id = (select auth.uid())::text);

-- 2. characters (direct owner_id check)
DROP POLICY IF EXISTS "characters_owner_all" ON public.characters;
CREATE POLICY "characters_owner_all" ON public.characters
  FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())::text)
  WITH CHECK (owner_id = (select auth.uid())::text);

-- 3. generation_jobs (direct owner_id check)
DROP POLICY IF EXISTS "generation_jobs_owner_all" ON public.generation_jobs;
CREATE POLICY "generation_jobs_owner_all" ON public.generation_jobs
  FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())::text)
  WITH CHECK (owner_id = (select auth.uid())::text);

-- 4. episodes (scoped via parent stories.owner_id)
DROP POLICY IF EXISTS "episodes_owner_all" ON public.episodes;
CREATE POLICY "episodes_owner_all" ON public.episodes
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.stories s
      WHERE s.id = episodes.story_id
        AND s.owner_id = (select auth.uid())::text
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.stories s
      WHERE s.id = episodes.story_id
        AND s.owner_id = (select auth.uid())::text
    )
  );

-- 5. productions (scoped via parent stories.owner_id)
DROP POLICY IF EXISTS "productions_owner_all" ON public.productions;
CREATE POLICY "productions_owner_all" ON public.productions
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.stories s
      WHERE s.id = productions.story_id
        AND s.owner_id = (select auth.uid())::text
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.stories s
      WHERE s.id = productions.story_id
        AND s.owner_id = (select auth.uid())::text
    )
  );

-- 6. production_characters (scoped via production -> story and character ownership)
DROP POLICY IF EXISTS "production_characters_owner_all" ON public.production_characters;
CREATE POLICY "production_characters_owner_all" ON public.production_characters
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.productions p
      JOIN public.stories s ON s.id = p.story_id
      WHERE p.id = production_characters.production_id
        AND s.owner_id = (select auth.uid())::text
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.productions p
      JOIN public.stories s ON s.id = p.story_id
      WHERE p.id = production_characters.production_id
        AND s.owner_id = (select auth.uid())::text
    )
    AND EXISTS (
      SELECT 1
      FROM public.characters c
      WHERE c.id = production_characters.character_id
        AND c.owner_id = (select auth.uid())::text
    )
  );

-- 7. storyboard_frames (scoped via production -> story)
DROP POLICY IF EXISTS "storyboard_frames_owner_all" ON public.storyboard_frames;
CREATE POLICY "storyboard_frames_owner_all" ON public.storyboard_frames
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.productions p
      JOIN public.stories s ON s.id = p.story_id
      WHERE p.id = storyboard_frames.production_id
        AND s.owner_id = (select auth.uid())::text
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.productions p
      JOIN public.stories s ON s.id = p.story_id
      WHERE p.id = storyboard_frames.production_id
        AND s.owner_id = (select auth.uid())::text
    )
  );

-- 8. publications (scoped via production -> story)
DROP POLICY IF EXISTS "publications_owner_all" ON public.publications;
CREATE POLICY "publications_owner_all" ON public.publications
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.productions p
      JOIN public.stories s ON s.id = p.story_id
      WHERE p.id = publications.production_id
        AND s.owner_id = (select auth.uid())::text
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.productions p
      JOIN public.stories s ON s.id = p.story_id
      WHERE p.id = publications.production_id
        AND s.owner_id = (select auth.uid())::text
    )
  );

-- Release Dashboard tables (unlimited accounts, scheduled releases, calendar to-dos)
CREATE TABLE IF NOT EXISTS public.social_accounts (
  id UUID PRIMARY KEY,
  owner_id VARCHAR(128) NOT NULL,
  owner_email VARCHAR(320),
  platform VARCHAR(32) NOT NULL,
  label VARCHAR(120) NOT NULL,
  handle VARCHAR(120) NOT NULL DEFAULT '',
  credentials JSONB,
  use_env_defaults BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_social_accounts_owner_platform
  ON public.social_accounts (owner_id, platform);

CREATE TABLE IF NOT EXISTS public.release_items (
  id UUID PRIMARY KEY,
  owner_id VARCHAR(128) NOT NULL,
  owner_email VARCHAR(320),
  story_id UUID REFERENCES public.stories(id) ON DELETE SET NULL,
  account_id UUID REFERENCES public.social_accounts(id) ON DELETE SET NULL,
  episode_number INTEGER NOT NULL DEFAULT 1,
  platform VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'scheduled',
  video_url VARCHAR(1024),
  thumbnail_url VARCHAR(1024),
  platform_meta JSONB,
  scheduled_at TIMESTAMPTZ NOT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  published_at TIMESTAMPTZ,
  external_post_id VARCHAR(255),
  external_post_url VARCHAR(1024),
  error_message TEXT,
  metrics JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_release_items_owner_scheduled
  ON public.release_items (owner_id, scheduled_at);
CREATE INDEX IF NOT EXISTS ix_release_items_status_scheduled
  ON public.release_items (status, scheduled_at);

CREATE TABLE IF NOT EXISTS public.release_todos (
  id UUID PRIMARY KEY,
  owner_id VARCHAR(128) NOT NULL,
  story_id UUID REFERENCES public.stories(id) ON DELETE SET NULL,
  title VARCHAR(200) NOT NULL,
  notes TEXT,
  due_date VARCHAR(16),
  priority VARCHAR(16) NOT NULL DEFAULT 'medium',
  completed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_release_todos_owner_due
  ON public.release_todos (owner_id, due_date);

ALTER TABLE IF EXISTS public.social_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.release_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.release_todos ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.social_accounts, public.release_items, public.release_todos FROM anon, public;
REVOKE ALL ON TABLE public.social_accounts, public.release_items, public.release_todos FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.social_accounts, public.release_items, public.release_todos TO authenticated;

DROP POLICY IF EXISTS "social_accounts_owner_all" ON public.social_accounts;
CREATE POLICY "social_accounts_owner_all" ON public.social_accounts
  FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())::text)
  WITH CHECK (owner_id = (select auth.uid())::text);

DROP POLICY IF EXISTS "release_items_owner_all" ON public.release_items;
CREATE POLICY "release_items_owner_all" ON public.release_items
  FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())::text)
  WITH CHECK (owner_id = (select auth.uid())::text);

DROP POLICY IF EXISTS "release_todos_owner_all" ON public.release_todos;
CREATE POLICY "release_todos_owner_all" ON public.release_todos
  FOR ALL TO authenticated
  USING (owner_id = (select auth.uid())::text)
  WITH CHECK (owner_id = (select auth.uid())::text);

-- Per-episode cover & video snapshot columns (allows switching back to any episode cleanly)
ALTER TABLE IF EXISTS public.episodes
  ADD COLUMN IF NOT EXISTS thumbnail_url VARCHAR(1024),
  ADD COLUMN IF NOT EXISTS thumbnail_prompt TEXT,
  ADD COLUMN IF NOT EXISTS video_url VARCHAR(1024),
  ADD COLUMN IF NOT EXISTS video_reel_plan JSONB;

-- Persisted GPU worker heartbeat state (replaces in-memory serverless dict; backend-only)
CREATE TABLE IF NOT EXISTS public.worker_state (
  key VARCHAR(64) PRIMARY KEY,
  gpu_name VARCHAR(200),
  model VARCHAR(160),
  queue_size INTEGER NOT NULL DEFAULT 0,
  last_heartbeat_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE IF EXISTS public.worker_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.worker_state FROM anon, authenticated, public;

-- Optional: Clean all existing rows to start completely fresh
-- TRUNCATE TABLE
--   public.storyboard_frames,
--   public.production_characters,
--   public.publications,
--   public.productions,
--   public.generation_jobs,
--   public.episodes,
--   public.characters,
--   public.stories
-- RESTART IDENTITY CASCADE;

-- Optional: Auto-delete abandoned anonymous guest data & accounts older than 48 hours.
-- First enable the pg_cron extension in Supabase Dashboard -> Database -> Extensions -> pg_cron.
-- SELECT cron.schedule(
--   'cleanup-anonymous-storyflow-guests',
--   '0 3 * * *',
--   $$
--     DELETE FROM public.stories
--     WHERE owner_id IN (
--       SELECT id::text FROM auth.users
--       WHERE is_anonymous = true AND created_at < now() - interval '48 hours'
--     );
--     DELETE FROM public.characters
--     WHERE owner_id IN (
--       SELECT id::text FROM auth.users
--       WHERE is_anonymous = true AND created_at < now() - interval '48 hours'
--     );
--     DELETE FROM auth.users
--     WHERE is_anonymous = true AND created_at < now() - interval '48 hours';
--   $$
-- );
