-- ============================================================================
-- Atomic Vote RPC, Poll Aggregation & GDPR Post-Event Purge Functions
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ATOMIC VOTE RPC: cast_poll_vote
-- High-throughput, stateless vote casting. Guarantees:
-- - Poll is currently open
-- - Option exists within poll
-- - Voter has not voted yet (enforced by DB constraint)
-- - Returns updated aggregated counts in the SAME response (0 websockets needed!)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cast_poll_vote(
    p_poll_id UUID,
    p_option_id TEXT,
    p_voter_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER -- Runs with elevated rights to bypass restrictive select RLS
SET search_path = public
AS $$
DECLARE
    v_poll_status TEXT;
    v_options JSONB;
    v_option_valid BOOLEAN := false;
    v_counts JSONB := '{}'::jsonb;
    v_total_votes BIGINT := 0;
    v_rec RECORD;
BEGIN
    -- 1. Check poll existence and status
    SELECT status, options INTO v_poll_status, v_options
    FROM public.polls
    WHERE id = p_poll_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'POLL_NOT_FOUND',
            'message', 'Poll does not exist.'
        );
    END IF;

    IF v_poll_status != 'open' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'POLL_NOT_OPEN',
            'message', 'This poll is no longer accepting votes.'
        );
    END IF;

    -- 2. Validate option_id exists within the poll's options array
    SELECT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_options) AS opt
        WHERE opt->>'id' = p_option_id
    ) INTO v_option_valid;

    IF NOT v_option_valid THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_OPTION',
            'message', 'Selected option is not valid for this poll.'
        );
    END IF;

    -- 3. Atomic insert with conflict detection
    BEGIN
        INSERT INTO public.poll_votes (poll_id, option_id, voter_id, created_at)
        VALUES (p_poll_id, p_option_id, p_voter_id, timezone('utc'::text, now()));
    EXCEPTION WHEN unique_violation THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ALREADY_VOTED',
            'message', 'You have already voted in this poll.'
        );
    END;

    -- 4. Aggregate static snapshot to return immediately to the phone
    FOR v_rec IN
        SELECT option_id, COUNT(*) AS count
        FROM public.poll_votes
        WHERE poll_id = p_poll_id
        GROUP BY option_id
    LOOP
        v_counts := jsonb_set(v_counts, ARRAY[v_rec.option_id], to_jsonb(v_rec.count));
        v_total_votes := v_total_votes + v_rec.count;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'code', 'VOTE_RECORDED',
        'voted_option_id', p_option_id,
        'total_votes', v_total_votes,
        'counts', v_counts
    );
END;
$$;

-- Grant execution to anon and authenticated callers
GRANT EXECUTE ON FUNCTION public.cast_poll_vote(UUID, TEXT, TEXT) TO anon, authenticated;


-- ----------------------------------------------------------------------------
-- 2. PROJECTOR AGGREGATION RPC: get_poll_results
-- Computes aggregated vote breakdown for /stage/:code and /mod screens
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_poll_results(p_poll_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_poll RECORD;
    v_counts JSONB := '{}'::jsonb;
    v_total_votes BIGINT := 0;
    v_rec RECORD;
BEGIN
    SELECT id, room_code, question, options, status INTO v_poll
    FROM public.polls
    WHERE id = p_poll_id;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    FOR v_rec IN
        SELECT option_id, COUNT(*) AS count
        FROM public.poll_votes
        WHERE poll_id = p_poll_id
        GROUP BY option_id
    LOOP
        v_counts := jsonb_set(v_counts, ARRAY[v_rec.option_id], to_jsonb(v_rec.count));
        v_total_votes := v_total_votes + v_rec.count;
    END LOOP;

    RETURN jsonb_build_object(
        'poll_id', v_poll.id,
        'room_code', v_poll.room_code,
        'question', v_poll.question,
        'options', v_poll.options,
        'status', v_poll.status,
        'total_votes', v_total_votes,
        'counts', v_counts,
        'timestamp', timezone('utc'::text, now())
    );
END;
$$;

-- Lookup results by 4-digit room code for /stage/:code
CREATE OR REPLACE FUNCTION public.get_poll_results_by_code(p_room_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target_id UUID;
BEGIN
    SELECT id INTO v_target_id
    FROM public.polls
    WHERE room_code = UPPER(TRIM(p_room_code))
    LIMIT 1;

    IF v_target_id IS NULL THEN
        RETURN NULL;
    END IF;

    RETURN public.get_poll_results(v_target_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_poll_results(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_poll_results_by_code(TEXT) TO anon, authenticated;


-- ----------------------------------------------------------------------------
-- 3. GDPR POST-EVENT PURGE: purge_post_event_data
-- Purges attendee tickets, QR payloads, and associated auth credentials
-- 14 days after the specified event date (or defaults to 14 days ago).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_post_event_data(p_event_date DATE DEFAULT CURRENT_DATE - INTERVAL '14 days')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_deleted_tickets INT := 0;
    v_deleted_tokens INT := 0;
BEGIN
    -- 1. Hard delete tickets created on or before target date
    WITH deleted AS (
        DELETE FROM public.tickets
        WHERE created_at <= (p_event_date::timestamptz + INTERVAL '14 days')
        RETURNING id
    )
    SELECT COUNT(*) INTO v_deleted_tickets FROM deleted;

    -- 2. Clear stale device tokens
    WITH deleted_tokens AS (
        DELETE FROM public.device_tokens
        WHERE last_seen_at <= (p_event_date::timestamptz + INTERVAL '14 days')
        RETURNING id
    )
    SELECT COUNT(*) INTO v_deleted_tokens FROM deleted_tokens;

    RETURN jsonb_build_object(
        'success', true,
        'purged_tickets', v_deleted_tickets,
        'purged_device_tokens', v_deleted_tokens,
        'cutoff_date', p_event_date
    );
END;
$$;

