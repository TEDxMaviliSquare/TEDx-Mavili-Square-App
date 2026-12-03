-- ============================================================================
-- RPC function: increment_live_control_version
--
-- Increments the version counter for a given table in live_control.
-- Used by sync-cms edge function after successful CMS upserts so mobile
-- clients can perform delta sync (only fetch tables whose version changed).
-- ============================================================================

CREATE OR REPLACE FUNCTION increment_live_control_version(table_name TEXT)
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
$$ LANGUAGE plpgsql;
