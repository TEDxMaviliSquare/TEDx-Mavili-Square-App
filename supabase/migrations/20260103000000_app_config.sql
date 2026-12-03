-- ============================================================================
-- Remote App Config (e.g. demo_mode toggle for App Store Review vs Attendees)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read app_config" ON public.app_config;
CREATE POLICY "Public read app_config"
    ON public.app_config
    FOR SELECT
    TO anon, authenticated
    USING (true);

-- Keep demo_mode enabled for review; flip to 'false' once approved
INSERT INTO public.app_config (key, value)
VALUES ('demo_mode', 'true')
ON CONFLICT (key) DO NOTHING;

