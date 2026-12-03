-- ============================================================================
-- Add version counters to live_control for delta sync
--
-- Each table (schedule_items, bts_posts, partners) gets a version counter.
-- When the CMS syncs a table, it increments the corresponding counter.
-- The mobile app compares its cached version against the remote version
-- and only fetches full tables whose version has increased.
-- ============================================================================

ALTER TABLE public.live_control
    ADD COLUMN IF NOT EXISTS schedule_v INT DEFAULT 0;

ALTER TABLE public.live_control
    ADD COLUMN IF NOT EXISTS bts_v INT DEFAULT 0;

ALTER TABLE public.live_control
    ADD COLUMN IF NOT EXISTS sponsors_v INT DEFAULT 0;

-- Initialize existing row
UPDATE public.live_control
SET schedule_v = COALESCE(schedule_v, 0),
    bts_v = COALESCE(bts_v, 0),
    sponsors_v = COALESCE(sponsors_v, 0)
WHERE id = 1;

-- Ensure singleton row exists
INSERT INTO public.live_control (id, schedule_v, bts_v, sponsors_v, tickets_mode)
VALUES (1, 0, 0, 0, 'off_season')
ON CONFLICT (id) DO NOTHING;
