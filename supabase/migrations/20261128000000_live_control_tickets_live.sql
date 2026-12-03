-- ============================================================================
-- Remote ticket-sale toggle on the live_control singleton.
-- `tickets_live=false` (pre-sale) / `true` (box office open), overridable at
-- runtime without a store rebuild. Cached client-side for offline.
-- For now pre-sales are on -> default false.
-- ============================================================================

ALTER TABLE public.live_control
    ADD COLUMN IF NOT EXISTS tickets_live BOOLEAN NOT NULL DEFAULT false;

-- ensure existing singleton exists, pre-sales on
INSERT INTO public.live_control (id, tickets_live)
VALUES (1, false)
ON CONFLICT (id) DO NOTHING;
