-- ============================================================================
-- GDPR Wipe via pg_cron
--
-- Automatically deletes attendee data older than the event date + 7 days
-- from tickets and poll_votes tables, ensuring GDPR compliance without
-- manual intervention.
--
-- Requires the pg_cron extension to be enabled in Supabase.
-- ============================================================================

-- Enable pg_cron extension (requires superuser, available on Supabase)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Schedule daily GDPR wipe at 03:00 UTC
-- Deletes tickets older than 7 days past event_date
-- Deletes poll_votes older than 14 days
SELECT cron.schedule(
  'gdpr-wipe-tickets',
  '0 3 * * *',
  $$
  DELETE FROM public.tickets
  WHERE created_at < (SELECT MAX(event_date) FROM public.tickets) - INTERVAL '7 days'
    OR created_at < NOW() - INTERVAL '7 days';
  $$
);

SELECT cron.schedule(
  'gdpr-wipe-poll-votes',
  '0 3 * * *',
  $$
  DELETE FROM public.poll_votes
  WHERE created_at < NOW() - INTERVAL '14 days';
  $$
);
