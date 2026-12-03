-- ============================================================================
-- Official TEDx Companion App - Schema Migration
-- Tables: tickets, schedule_items, bts_posts, live_control, polls, poll_votes,
--         device_tokens, partners
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TICKETS (Eventora Mirror)
-- Stores purchased Eventora tickets synced via Data Transfer API or CSV backup.
-- Strict GDPR minimization: stores only lookup and verification data.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    eventora_order_id TEXT,
    eventora_ticket_id TEXT UNIQUE,
    attendee_email TEXT NOT NULL,
    attendee_name TEXT NOT NULL,
    ticket_type TEXT NOT NULL DEFAULT 'General Admission',
    qr_payload TEXT NOT NULL, -- Verbatim string issued by Eventora
    status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'used', 'cancelled')),
    seat_info TEXT,
    checked_in_at TIMESTAMPTZ,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Indices for fast ticket resolution by email (lowercased) and QR payload
CREATE INDEX IF NOT EXISTS idx_tickets_email ON public.tickets (LOWER(attendee_email));
CREATE INDEX IF NOT EXISTS idx_tickets_qr_payload ON public.tickets (qr_payload);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON public.tickets (status);

-- ----------------------------------------------------------------------------
-- 2. SCHEDULE_ITEMS (CMS mirror from Google Sheets)
-- Master event agenda across stages, workshops, and breaks.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.schedule_items (
    id TEXT PRIMARY KEY, -- String ID matching Google Sheets row key (e.g., "sch_01")
    stage TEXT NOT NULL CHECK (stage IN ('Main Stage', 'Workshops', 'Breaks', 'Performances')),
    start_time TIME NOT NULL, -- HH:MM format
    end_time TIME NOT NULL,   -- HH:MM format
    type TEXT NOT NULL CHECK (type IN ('talk', 'workshop', 'break', 'performance', 'panel')),
    title TEXT NOT NULL,
    speaker_name TEXT,
    speaker_tagline TEXT,
    bio TEXT,
    photo_url TEXT,
    resource_links JSONB DEFAULT '[]'::jsonb, -- Array of { title, url }
    order_index INT NOT NULL DEFAULT 0,
    is_visible BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_schedule_stage ON public.schedule_items (stage);
CREATE INDEX IF NOT EXISTS idx_schedule_times ON public.schedule_items (start_time, end_time);
CREATE INDEX IF NOT EXISTS idx_schedule_visible ON public.schedule_items (is_visible);

-- ----------------------------------------------------------------------------
-- 3. BTS_POSTS (Behind the Scenes & News Feed)
-- Organizer-curated announcements and pre-event hype. Read-only for attendees.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bts_posts (
    id TEXT PRIMARY KEY, -- String ID matching Google Sheets row key (e.g., "bts_01")
    published_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    tag TEXT NOT NULL CHECK (tag IN ('Behind the Scenes', 'Teaser', 'Announcement', 'Speaker Spotlight')),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    image_url TEXT,
    pinned BOOLEAN NOT NULL DEFAULT false,
    is_visible BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_bts_pinned_date ON public.bts_posts (pinned DESC, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_bts_visible ON public.bts_posts (is_visible);

-- ----------------------------------------------------------------------------
-- 4. LIVE_CONTROL (Global Stage Delay & Dynamic Banner)
-- Single-row operational state synced from Google Sheets 'Live_Control' tab.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.live_control (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1), -- Enforce singleton row
    delay_minutes INT NOT NULL DEFAULT 0,
    live_banner_message TEXT,
    active_poll_code VARCHAR(4),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Pre-seed singleton row
INSERT INTO public.live_control (id, delay_minutes, live_banner_message, active_poll_code)
VALUES (1, 0, NULL, NULL)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 5. POLLS (Stage Questions & Room Codes)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.polls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_code VARCHAR(4) NOT NULL UNIQUE, -- 4-digit code e.g. "4921"
    question TEXT NOT NULL,
    options JSONB NOT NULL, -- Array of { id: string, text: string } (2-4 options)
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
    trigger_home_banner BOOLEAN NOT NULL DEFAULT false,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_polls_room_code ON public.polls (room_code);
CREATE INDEX IF NOT EXISTS idx_polls_status ON public.polls (status);

-- ----------------------------------------------------------------------------
-- 6. POLL_VOTES (Attendee Votes)
-- Enforces strictly 1 vote per voter per poll via UNIQUE(poll_id, voter_id).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.poll_votes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id UUID NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
    option_id TEXT NOT NULL,
    voter_id TEXT NOT NULL, -- Device UUID or auth.uid()
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_poll_voter UNIQUE (poll_id, voter_id)
);

CREATE INDEX IF NOT EXISTS idx_poll_votes_poll ON public.poll_votes (poll_id);
CREATE INDEX IF NOT EXISTS idx_poll_votes_poll_option ON public.poll_votes (poll_id, option_id);

-- ----------------------------------------------------------------------------
-- 7. DEVICE_TOKENS (Push Notification Registry)
-- Maps FCM / APNs tokens to authenticated attendees or anonymous devices.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.device_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token TEXT NOT NULL UNIQUE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
    device_uuid TEXT,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_device_tokens_user ON public.device_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_device_tokens_token ON public.device_tokens (token);

-- ----------------------------------------------------------------------------
-- 8. PARTNERS (Sponsors & Community Showcase)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.partners (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    tier TEXT NOT NULL CHECK (tier IN ('Title', 'Platinum', 'Gold', 'In-Kind', 'Community')),
    description TEXT NOT NULL,
    booth_location TEXT,
    logo_url TEXT NOT NULL,
    website_url TEXT,
    order_index INT NOT NULL DEFAULT 0,
    is_visible BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_partners_tier_order ON public.partners (tier, order_index);
CREATE INDEX IF NOT EXISTS idx_partners_visible ON public.partners (is_visible);

