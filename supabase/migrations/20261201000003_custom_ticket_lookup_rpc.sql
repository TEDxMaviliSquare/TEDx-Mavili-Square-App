-- ============================================================================
-- Custom ticket lookup RPC (bypasses Supabase Auth 2 emails/hour Free tier limit)
--
-- Allows looking up tickets by email without using Supabase Auth's OTP system,
 * which is capped at 2 emails/hour on the Free tier.
--
-- The RPC is SECURITY DEFINER, meaning it runs with the service role's
-- privileges, bypassing RLS. Input is normalized (LOWER(TRIM(email))) to
-- prevent case-sensitivity and whitespace issues.
-- ============================================================================

CREATE OR REPLACE FUNCTION get_ticket_by_email(p_email TEXT)
RETURNS TABLE (
  id TEXT,
  attendee_email TEXT,
  attendee_name TEXT,
  ticket_type TEXT,
  qr_payload TEXT,
  status TEXT,
  seat_info TEXT,
  created_at TIMESTAMPTZ
) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT
    id,
    attendee_email,
    attendee_name,
    ticket_type,
    qr_payload,
    status,
    seat_info,
    created_at
  FROM public.tickets
  WHERE LOWER(TRIM(attendee_email)) = LOWER(TRIM(p_email))
    AND status = 'valid';
END;
$$;

-- Grant execute on the function to the anon role (used by the client)
GRANT EXECUTE ON FUNCTION get_ticket_by_email(TEXT) TO anon;
