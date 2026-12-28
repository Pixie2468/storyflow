-- Story Verse fresh database setup for Supabase PostgreSQL.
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

-- Enable Row Level Security (data access goes through FastAPI with verified Supabase JWTs)
ALTER TABLE IF EXISTS public.stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.productions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.production_characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storyboard_frames ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.generation_jobs ENABLE ROW LEVEL SECURITY;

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
--   'cleanup-anonymous-storyverse-guests',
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
