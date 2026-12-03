-- ============================================================================
-- Schedule polish fields: optional topic tag + speaker social links
-- (all nullable; existing rows and sheets without these columns are unaffected)
-- ============================================================================

ALTER TABLE public.schedule_items
    ADD COLUMN IF NOT EXISTS topic_tag TEXT;

ALTER TABLE public.schedule_items
    ADD COLUMN IF NOT EXISTS linkedin_url TEXT;

ALTER TABLE public.schedule_items
    ADD COLUMN IF NOT EXISTS instagram_url TEXT;

ALTER TABLE public.schedule_items
    ADD COLUMN IF NOT EXISTS website_url TEXT;
