-- ============================================================================
-- Migration: Featured TEDx Talks (Bi-Weekly 5-Talk Lineup) & Delta Sync
-- Replaces BTS_Feed with public.featured_talks + live_control.talks_v
-- ============================================================================

-- 1. Create public.featured_talks table
CREATE TABLE IF NOT EXISTS public.featured_talks (
    id TEXT PRIMARY KEY, -- e.g. 'slot-1' .. 'slot-5'
    slot INT NOT NULL UNIQUE CHECK (slot >= 1 AND slot <= 5),
    video_id VARCHAR(11) NOT NULL CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
    youtube_url TEXT NOT NULL,
    title TEXT NOT NULL,
    speaker TEXT NOT NULL,
    curator_note TEXT,
    tag TEXT,
    thumbnail_url TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'draft')),
    published_label TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_featured_talks_slot_status
    ON public.featured_talks (status, slot);

-- 2. Enable Row Level Security (RLS)
ALTER TABLE public.featured_talks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view live featured talks" ON public.featured_talks;
CREATE POLICY "Public can view live featured talks"
    ON public.featured_talks
    FOR SELECT
    TO anon, authenticated
    USING (status = 'live');

DROP POLICY IF EXISTS "Block direct client featured_talks insert" ON public.featured_talks;
CREATE POLICY "Block direct client featured_talks insert"
    ON public.featured_talks
    FOR INSERT
    TO public
    WITH CHECK (false);

DROP POLICY IF EXISTS "Block direct client featured_talks update" ON public.featured_talks;
CREATE POLICY "Block direct client featured_talks update"
    ON public.featured_talks
    FOR UPDATE
    TO public
    USING (false);

DROP POLICY IF EXISTS "Block direct client featured_talks delete" ON public.featured_talks;
CREATE POLICY "Block direct client featured_talks delete"
    ON public.featured_talks
    FOR DELETE
    TO public
    USING (false);

-- 3. Add talks_v version counter to live_control for delta sync
ALTER TABLE public.live_control
    ADD COLUMN IF NOT EXISTS talks_v INT NOT NULL DEFAULT 1;

UPDATE public.live_control
SET talks_v = COALESCE(talks_v, 1)
WHERE id = 1;

-- 4. Update increment_live_control_version RPC to support 'talks_v' (and fix DECLARE)
CREATE OR REPLACE FUNCTION public.increment_live_control_version(table_name TEXT)
RETURNS INT AS $$
DECLARE
  result INT;
BEGIN
  CASE table_name
    WHEN 'schedule' THEN
      UPDATE public.live_control
      SET schedule_v = COALESCE(schedule_v, 0) + 1
      WHERE id = 1
      RETURNING schedule_v INTO STRICT result;
    WHEN 'talks_v', 'talks' THEN
      UPDATE public.live_control
      SET talks_v = COALESCE(talks_v, 1) + 1
      WHERE id = 1
      RETURNING talks_v INTO STRICT result;
    WHEN 'bts' THEN
      UPDATE public.live_control
      SET bts_v = COALESCE(bts_v, 0) + 1
      WHERE id = 1
      RETURNING bts_v INTO STRICT result;
    WHEN 'sponsors' THEN
      UPDATE public.live_control
      SET sponsors_v = COALESCE(sponsors_v, 0) + 1
      WHERE id = 1
      RETURNING sponsors_v INTO STRICT result;
    ELSE
      RAISE EXCEPTION 'Unknown table_name: %', table_name;
  END CASE;

  RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
