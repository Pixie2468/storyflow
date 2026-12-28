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
