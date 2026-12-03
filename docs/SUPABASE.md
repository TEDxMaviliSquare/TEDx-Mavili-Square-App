# Supabase Schema & Migrations

## Database Overview

All tables have Row Level Security (RLS) enabled. Public read policies allow anonymous access for read-only tables. Writes go through edge functions using the service role key.

## Migration History

| Migration | Description |
|-----------|-------------|
| `20260101000000_init_tedx_schema.sql` | Initial schema: tickets, schedule_items, bts_posts, live_control, polls, poll_votes, device_tokens, partners |
| `20260101000001_rls_policies.sql` | RLS policies for all tables |
| `20260101000002_vote_rpc_and_functions.sql` | `cast_poll_vote` RPC + `get_poll_results` RPC |
| `20260102000000_push_history_and_mod_rpc.sql` | Push history table + mod RPCs |
| `20260103000000_app_config.sql` | `app_config` table (feature flags like demo_mode) |
| `20260104000000_schedule_polish_fields.sql` | Added `topic_tag`, `linkedin_url`, `instagram_url`, `website_url` to schedule_items |
| `20261128000000_live_control_tickets_live.sql` | Added `tickets_live` boolean to live_control (default false) |
| `20261201000000_live_control_tickets_mode.sql` | Added `tickets_mode` TEXT column; migrates data from `tickets_live` boolean |
| `20261201000001_live_control_version_counters.sql` | Added `schedule_v`, `bts_v`, `sponsors_v` version counters |
| `20261201000002_increment_live_control_version_rpc.sql` | RPC function `increment_live_control_version(table_name)` |
| `20261201000003_custom_ticket_lookup_rpc.sql` | RPC function `get_ticket_by_email(p_email)` — SECURITY DEFINER |
| `20261201000003_gdpr_wipe_pg_cron.sql` | `pg_cron` extension + daily GDPR wipe jobs |

## Key Tables

### tickets
Eventora ticket mirror. Synced via Eventora CSV import (ModScreen) or manual entry.

```sql
id UUID PK, eventora_order_id TEXT, eventora_ticket_id TEXT UNIQUE,
attendee_email TEXT, attendee_name TEXT, ticket_type TEXT,
qr_payload TEXT, status CHECK (valid/used/cancelled), seat_info TEXT,
metadata JSONB, checked_in_at TIMESTAMPTZ, created_at, updated_at TIMESTAMPTZ
```

### schedule_items
CMS-synced from Google Sheets 'Schedule' tab.

```sql
id TEXT PRIMARY KEY,
stage TEXT CHECK (stage IN ('Main Stage','Workshops','Breaks','Performances')),
start_time TIME, end_time TIME,
type TEXT CHECK (type IN ('talk','workshop','break','performance','panel')),
title TEXT, speaker_name TEXT, speaker_tagline TEXT, bio TEXT,
photo_url TEXT, resource_links JSONB DEFAULT '[]',
order_index INT DEFAULT 0, is_visible BOOLEAN DEFAULT true,
topic_tag TEXT, linkedin_url TEXT, instagram_url TEXT, website_url TEXT,
created_at, updated_at TIMESTAMPTZ
```

### live_control
Singleton operational state (`id = 1` enforced by check constraint).

```sql
id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
delay_minutes INT DEFAULT 0,
live_banner_message TEXT,
active_poll_code VARCHAR(4),
updated_at TIMESTAMPTZ,
tickets_live BOOLEAN DEFAULT false,
tickets_mode TEXT DEFAULT 'off_season',
schedule_v INT DEFAULT 0,
bts_v INT DEFAULT 0,
sponsors_v INT DEFAULT 0
```

### polls / poll_votes

```sql
polls: id UUID PK, room_code VARCHAR(4) UNIQUE, question TEXT,
       options JSONB, status CHECK (draft/open/closed),
       trigger_home_banner BOOLEAN, created_by UUID, created_at, updated_at

poll_votes: poll_id, voter_id, UNIQUE(poll_id, voter_id), created_at
```

### device_tokens
Push notification device tokens.

```sql
token TEXT PK, platform TEXT, device_uuid TEXT, user_id UUID,
last_seen_at TIMESTAMPTZ
```

### app_config
Feature flags.

```sql
key TEXT PK, value TEXT, updated_at TIMESTAMPTZ
-- Seed: ('demo_mode', 'true')
```

### app_config Usage

```sql
-- Disable demo mode for production attendees:
UPDATE app_config SET value = 'false' WHERE key = 'demo_mode';
```

When `demo_mode = 'false'`:
- `TicketService.isDemoMode()` returns `false` (no reviewer demo button)
- `ModService` still requires passcode (production mode)

## Applying Migrations

```bash
# Install Supabase CLI (if not installed)
npm install -g supabase

# Link to your project
supabase link --project-ref <your-project-ref>

# Push all migrations (creates tables, RLS policies, RPCs, feature flags)
supabase db push

# Or apply manually in Supabase SQL Editor
```

**Do not skip this step.** Without the migrations, `refreshFromNetwork()` may error on `.single()` queries against `live_control` (no row exists), and `demo_mode` will not be configurable.

## Critical: `isConfiguredWithProductionSupabase()` Behavior

```ts
export const isConfiguredWithProductionSupabase = (): boolean => {
  return (
    !!import.meta.env.VITE_SUPABASE_URL &&
    !import.meta.env.VITE_SUPABASE_URL.includes('demo-tedx-companion')
  );
};
```

This returns `false` (demo mode) when:
- `VITE_SUPABASE_URL` is unset or empty
- `VITE_SUPABASE_URL` contains `demo-tedx-companion`

It returns `true` (production mode) only when a real Supabase URL is configured. In production mode, `getTicketsLive()` queries Supabase, `verifyPasscode()` calls the `mod-api` edge function, and `sendEmailOtp()`/`verifyEmailOtp()` use Supabase Auth. In demo mode, all of these fall back to mock/local behavior.

**Do not set `VITE_SUPABASE_URL` to a value containing `demo-tedx-companion` unless you intend demo mode.**

## Custom Ticket Lookup RPC

`get_ticket_by_email(p_email)` is a SECURITY DEFINER function that bypasses RLS to look up tickets by email without using Supabase Auth's 2 emails/hour limit:

```sql
-- Usage
SELECT * FROM get_ticket_by_email('attendee@example.com');
```

## push_broadcasts Table

Created by `20260102000000_push_history_and_mod_rpc.sql`. Stores broadcast history for the Polls/SendPush features.

```sql
id TEXT PK, title TEXT, body TEXT, sent_at TIMESTAMPTZ,
delivered_count INT, failed_count INT, total_targeted INT
```

## Seed Data

`supabase/seed.sql` contains initial data. Run in Supabase SQL Editor after migrations if starting fresh.
