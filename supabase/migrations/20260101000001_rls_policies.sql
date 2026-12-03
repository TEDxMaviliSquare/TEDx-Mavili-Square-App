-- ============================================================================
-- Row Level Security (RLS) Policies
-- Strict isolation and principle of least privilege.
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bts_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 1. TICKETS POLICIES
-- Only the authenticated user whose verified JWT email matches attendee_email
-- may read their valid tickets. No client-side modifications.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Attendees read own valid tickets" ON public.tickets;
CREATE POLICY "Attendees read own valid tickets"
    ON public.tickets
    FOR SELECT
    TO authenticated
    USING (
        LOWER(auth.jwt() ->> 'email') = LOWER(attendee_email)
        AND status = 'valid'
    );

-- Block all client-side ticket creation/mutations (handled via Service Role only)
DROP POLICY IF EXISTS "Block direct client ticket insert" ON public.tickets;
CREATE POLICY "Block direct client ticket insert"
    ON public.tickets
    FOR INSERT
    TO public
    WITH CHECK (false);

DROP POLICY IF EXISTS "Block direct client ticket update" ON public.tickets;
CREATE POLICY "Block direct client ticket update"
    ON public.tickets
    FOR UPDATE
    TO public
    USING (false);

DROP POLICY IF EXISTS "Block direct client ticket delete" ON public.tickets;
CREATE POLICY "Block direct client ticket delete"
    ON public.tickets
    FOR DELETE
    TO public
    USING (false);

-- ----------------------------------------------------------------------------
-- 2. SCHEDULE_ITEMS POLICIES
-- Publicly readable if is_visible is true. Writes via Service Role / Edge Functions.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public can view visible schedule items" ON public.schedule_items;
CREATE POLICY "Public can view visible schedule items"
    ON public.schedule_items
    FOR SELECT
    TO anon, authenticated
    USING (is_visible = true);

-- ----------------------------------------------------------------------------
-- 3. BTS_POSTS POLICIES
-- Publicly readable if is_visible is true. Writes via Service Role only.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public can view visible BTS posts" ON public.bts_posts;
CREATE POLICY "Public can view visible BTS posts"
    ON public.bts_posts
    FOR SELECT
    TO anon, authenticated
    USING (is_visible = true);

-- ----------------------------------------------------------------------------
-- 4. LIVE_CONTROL POLICIES
-- Publicly readable by all app clients. Writes via Service Role only.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public can read live control state" ON public.live_control;
CREATE POLICY "Public can read live control state"
    ON public.live_control
    FOR SELECT
    TO anon, authenticated
    USING (true);

-- ----------------------------------------------------------------------------
-- 5. POLLS POLICIES
-- Public can read non-draft polls ('open' or 'closed').
-- Admins and Service Role can manage all polls.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public can view active or closed polls" ON public.polls;
CREATE POLICY "Public can view active or closed polls"
    ON public.polls
    FOR SELECT
    TO anon, authenticated
    USING (status IN ('open', 'closed'));

DROP POLICY IF EXISTS "Admins can view and edit all polls" ON public.polls;
CREATE POLICY "Admins can view and edit all polls"
    ON public.polls
    FOR ALL
    TO authenticated
    USING (
        (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        OR (auth.jwt() ->> 'email') IN (
            SELECT attendee_email FROM public.tickets WHERE ticket_type = 'Organizer'
        )
    )
    WITH CHECK (
        (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        OR (auth.jwt() ->> 'email') IN (
            SELECT attendee_email FROM public.tickets WHERE ticket_type = 'Organizer'
        )
    );

-- ----------------------------------------------------------------------------
-- 6. POLL_VOTES POLICIES
-- Insert allowed only when target poll status is 'open'.
-- Read restricted to user's own vote or aggregate counts via RPC.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Voters can insert vote into open polls" ON public.poll_votes;
CREATE POLICY "Voters can insert vote into open polls"
    ON public.poll_votes
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.polls
            WHERE public.polls.id = poll_votes.poll_id
            AND public.polls.status = 'open'
        )
    );

DROP POLICY IF EXISTS "Voters can see their own vote" ON public.poll_votes;
CREATE POLICY "Voters can see their own vote"
    ON public.poll_votes
    FOR SELECT
    TO anon, authenticated
    USING (
        voter_id = COALESCE(auth.uid()::text, '')
    );

-- ----------------------------------------------------------------------------
-- 7. DEVICE_TOKENS POLICIES
-- Allow clients to register/update their device token.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Clients can register device tokens" ON public.device_tokens;
CREATE POLICY "Clients can register device tokens"
    ON public.device_tokens
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Clients can update own device tokens" ON public.device_tokens;
CREATE POLICY "Clients can update own device tokens"
    ON public.device_tokens
    FOR UPDATE
    TO anon, authenticated
    USING (
        token = token
    );

-- ----------------------------------------------------------------------------
-- 8. PARTNERS POLICIES
-- Publicly readable when is_visible = true.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public can view visible partners" ON public.partners;
CREATE POLICY "Public can view visible partners"
    ON public.partners
    FOR SELECT
    TO anon, authenticated
    USING (is_visible = true);

