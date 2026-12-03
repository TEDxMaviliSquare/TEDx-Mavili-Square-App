-- ============================================================================
-- Add tickets_mode column to live_control (replaces tickets_live boolean)
--
-- tickets_mode is a TEXT column with one of three values:
--   'off_season'  - Ticket sales not yet started (pre-sale view)
--   'live'        - Ticket sales are active (login/unlock view)
--   'sold_out'    - Tickets sold out (login view with sold-out badge)
--
-- Migration strategy:
--   1. Add tickets_mode column (TEXT, nullable)
--   2. Migrate data from tickets_live BOOLEAN:
 *      false -> 'off_season'
 *      true  -> 'live'
 *      NULL  -> 'off_season' (default)
--   3. Keep tickets_live column for backward compatibility (can be dropped later)
-- ============================================================================

ALTER TABLE public.live_control
    ADD COLUMN IF NOT EXISTS tickets_mode TEXT;

-- Migrate existing tickets_live boolean values to tickets_mode text
UPDATE public.live_control
SET tickets_mode = CASE
    WHEN tickets_live = TRUE THEN 'live'
    WHEN tickets_live = FALSE THEN 'off_season'
    ELSE 'off_season'
END
WHERE tickets_mode IS NULL;

-- Set default for any remaining NULL values
UPDATE public.live_control
SET tickets_mode = 'off_season'
WHERE tickets_mode IS NULL;

-- Ensure singleton row exists with tickets_mode = 'off_season'
INSERT INTO public.live_control (id, tickets_mode)
VALUES (1, 'off_season')
ON CONFLICT (id) DO NOTHING;
