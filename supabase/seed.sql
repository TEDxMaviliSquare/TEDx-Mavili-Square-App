-- ============================================================================
-- Seed Data & Apple App Store Guideline 4.2 Reviewer Verification Seed
-- Ensures App Store Reviewers and QA can immediately log in and test:
-- 1. Passwordless 6-digit Email OTP login with demo ticket
-- 2. Exact Eventora QR rendering with auto-brightness boost
-- 3. Live Schedule with delay calculation
-- 4. Interactive live stage poll (Room Code: 4921)
-- 5. BTS announcements and partner directory
-- ============================================================================

-- 1. Live Control State
INSERT INTO public.live_control (id, delay_minutes, live_banner_message, active_poll_code, updated_at)
VALUES (
    1,
    0,
    'Welcome to TEDx! Live Q&A and stage polls are active throughout the day.',
    '4921',
    timezone('utc'::text, now())
)
ON CONFLICT (id) DO UPDATE SET
    delay_minutes = EXCLUDED.delay_minutes,
    live_banner_message = EXCLUDED.live_banner_message,
    active_poll_code = EXCLUDED.active_poll_code,
    updated_at = timezone('utc'::text, now());

-- 2. Apple Reviewer & Demo Tickets
-- Email: reviewer@tedx-review.test & demo@tedx.test
INSERT INTO public.tickets (
    eventora_order_id,
    eventora_ticket_id,
    attendee_email,
    attendee_name,
    ticket_type,
    qr_payload,
    status,
    seat_info
)
VALUES
    (
        'EV-ORD-9001',
        'EV-TCK-9001-A',
        'reviewer@tedx-review.test',
        'App Store Reviewer',
        'VIP Access',
        'EVENTORA:TEDX2026:TKT-9001-VIP-REVIEWER-VERIFIED',
        'valid',
        'Row B, Seat 14'
    ),
    (
        'EV-ORD-9001',
        'EV-TCK-9001-B',
        'reviewer@tedx-review.test',
        'App Store Reviewer Guest',
        'General Admission',
        'EVENTORA:TEDX2026:TKT-9001-GA-GUEST-VERIFIED',
        'valid',
        'Row B, Seat 15'
    ),
    (
        'EV-ORD-9002',
        'EV-TCK-9002-A',
        'demo@tedx.test',
        'Alex Morgan',
        'General Admission',
        'EVENTORA:TEDX2026:TKT-9002-GA-ALEX-VERIFIED',
        'valid',
        'Balcony Row A, Seat 4'
    )
ON CONFLICT (eventora_ticket_id) DO NOTHING;

-- 3. Live Polls (Active Main-Stage Demo Poll)
INSERT INTO public.polls (
    id,
    room_code,
    question,
    options,
    status,
    trigger_home_banner
)
VALUES
    (
        '11111111-2222-3333-4444-555555555555',
        '4921',
        'Which emerging shift will redefine human connection the most over the next decade?',
        '[
            {"id": "opt_ai", "text": "Empathic AI & Conversational Companions"},
            {"id": "opt_ar", "text": "Spatial Computing & Holographic Workspaces"},
            {"id": "opt_bio", "text": "Synthetic Biology & Neural Interfaces"},
            {"id": "opt_climate", "text": "Regenerative Communities & Localism"}
        ]'::jsonb,
        'open',
        true
    ),
    (
        '22222222-3333-4444-5555-666666666666',
        '8802',
        'Workshop Check-in: What is your primary design focus?',
        '[
            {"id": "opt_ux", "text": "UI/UX & Design Systems"},
            {"id": "opt_arch", "text": "Systems Architecture"},
            {"id": "opt_prod", "text": "Product Strategy"}
        ]'::jsonb,
        'closed',
        false
    )
ON CONFLICT (room_code) DO NOTHING;

-- Pre-seed sample votes for room 4921
INSERT INTO public.poll_votes (poll_id, option_id, voter_id)
VALUES
    ('11111111-2222-3333-4444-555555555555', 'opt_ai', 'seed_voter_01'),
    ('11111111-2222-3333-4444-555555555555', 'opt_ai', 'seed_voter_02'),
    ('11111111-2222-3333-4444-555555555555', 'opt_ar', 'seed_voter_03'),
    ('11111111-2222-3333-4444-555555555555', 'opt_bio', 'seed_voter_04'),
    ('11111111-2222-3333-4444-555555555555', 'opt_climate', 'seed_voter_05')
ON CONFLICT (poll_id, voter_id) DO NOTHING;

-- 4. Master Schedule Items
INSERT INTO public.schedule_items (
    id, stage, start_time, end_time, type, title, speaker_name, speaker_tagline, bio, photo_url, order_index, is_visible
)
VALUES
    (
        'sch_01',
        'Main Stage',
        '09:00',
        '09:45',
        'break',
        'Attendee Registration & Morning Coffee',
        NULL,
        NULL,
        'Check-in at the foyer with your Eventora QR pass. Complimentary artisan coffee and networking.',
        NULL,
        1,
        true
    ),
    (
        'sch_02',
        'Main Stage',
        '09:45',
        '10:00',
        'talk',
        'Opening Remarks & Curator Welcome',
        'Curator Team',
        'Organizing Committee',
        'Welcome to this edition of TEDx. Setting the stage for our theme: Uncharted Horizons.',
        NULL,
        2,
        true
    ),
    (
        'sch_03',
        'Main Stage',
        '10:00',
        '10:30',
        'talk',
        'The Architecture of Wonder: Designing for Awe',
        'Dr. Elena Rostova',
        'Cognitive Neuroscientist & Spatial Architect',
        'Dr. Rostova explores how physical and digital environments reshape neural plasticity and collective imagination.',
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop',
        3,
        true
    ),
    (
        'sch_04',
        'Main Stage',
        '10:30',
        '11:00',
        'performance',
        'Harmonic Waves: Acoustic Experiments in Sound',
        'Kaelen Voss',
        'Electronic Cellist & Sound Sculptor',
        'A multi-sensory sound performance combining modular synthesis with live acoustic instrumentation.',
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop',
        4,
        true
    ),
    (
        'sch_05',
        'Workshops',
        '11:30',
        '12:30',
        'workshop',
        'Designing for Dimmed Environments: The Dark UI Masterclass',
        'Maya Lin',
        'Principal Interface Architect',
        'Interactive session on contrast ratios, OLED battery conservation, and theatrical interaction design.',
        NULL,
        5,
        true
    ),
    (
        'sch_06',
        'Main Stage',
        '14:00',
        '14:35',
        'talk',
        'Beyond the Model: Responsible Artificial Systems',
        'Marcus Sterling',
        'AI Alignment Researcher & Author',
        'Examining the ethical boundaries and socio-technical ramifications of autonomous intelligent agents.',
        'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500&auto=format&fit=crop',
        6,
        true
    )
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    speaker_name = EXCLUDED.speaker_name,
    speaker_tagline = EXCLUDED.speaker_tagline,
    bio = EXCLUDED.bio,
    photo_url = EXCLUDED.photo_url;

-- 5. Behind the Scenes (BTS) Feed
INSERT INTO public.bts_posts (
    id, published_at, tag, title, body, image_url, pinned, is_visible
)
VALUES
    (
        'bts_01',
        timezone('utc'::text, now() - INTERVAL '2 days'),
        'Behind the Scenes',
        'Stage Lighting Calibration in the Grand Auditorium',
        'Our technical production crew spent the last 48 hours mapping the acoustic ceiling fixtures and tuning the 4K projector feeds to ensure pitch-black auditorium contrast for all talks.',
        'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=800&auto=format&fit=crop',
        true,
        true
    ),
    (
        'bts_02',
        timezone('utc'::text, now() - INTERVAL '5 days'),
        'Speaker Spotlight',
        'Sneak Peek: Dr. Elena Rostova on Spatial Memory',
        'Get ready for Session 1! Dr. Rostova has prepared an interactive auditorium experiment exploring how ceiling height influences creative problem solving.',
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=800&auto=format&fit=crop',
        false,
        true
    ),
    (
        'bts_03',
        timezone('utc'::text, now() - INTERVAL '8 days'),
        'Teaser',
        'Exclusive Event Lanyards & Eco Merch Drop',
        'Every attendee will receive an RFID-free, 100% recycled organic bamboo lanyard designed in collaboration with our title partner.',
        'https://images.unsplash.com/photo-1511578314322-379afb476865?w=800&auto=format&fit=crop',
        false,
        true
    )
ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    body = EXCLUDED.body,
    image_url = EXCLUDED.image_url,
    pinned = EXCLUDED.pinned;

-- 6. Partners & Sponsors
INSERT INTO public.partners (
    id, name, tier, description, booth_location, logo_url, website_url, order_index, is_visible
)
VALUES
    (
        'ptn_01',
        'Nova Labs',
        'Title',
        'Pioneering sustainable computing architectures and ethical neural models for modern research.',
        'Main Foyer, Booth A1',
        'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=200&auto=format&fit=crop',
        'https://example.com/novalabs',
        1,
        true
    ),
    (
        'ptn_02',
        'Vanguard Studio',
        'Platinum',
        'Award-winning architectural studio shaping low-carbon community spaces worldwide.',
        'Innovation Gallery, Booth B3',
        'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=200&auto=format&fit=crop',
        'https://example.com/vanguard',
        2,
        true
    ),
    (
        'ptn_03',
        'Artisan Roast',
        'In-Kind',
        'Official specialty coffee partner keeping our speakers, organizers, and attendees energized.',
        'Atrium Coffee Bar',
        'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=200&auto=format&fit=crop',
        'https://example.com/artisan',
        3,
        true
    )
ON CONFLICT (id) DO NOTHING;

