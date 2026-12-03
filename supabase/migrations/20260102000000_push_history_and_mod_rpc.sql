-- ============================================================================
-- Migration: Push Broadcast History Log
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.push_broadcasts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    delivered_count INT NOT NULL DEFAULT 0,
    failed_count INT NOT NULL DEFAULT 0,
    total_targeted INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_push_broadcasts_created_at
    ON public.push_broadcasts (created_at DESC);

ALTER TABLE public.push_broadcasts ENABLE ROW LEVEL SECURITY;

-- Only admins/organizers can read broadcast logs via client; writes happen via Service Role
DROP POLICY IF EXISTS "Admins can view push broadcasts" ON public.push_broadcasts;
CREATE POLICY "Admins can view push broadcasts"
    ON public.push_broadcasts
    FOR SELECT
    TO authenticated
    USING (
        (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        OR (auth.jwt() ->> 'email') IN (
            SELECT attendee_email FROM public.tickets WHERE ticket_type = 'Organizer'
        )
    );

