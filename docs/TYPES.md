# TypeScript Types

## src/types/index.ts — Shared Interfaces

### ScheduleStage
`'Main Stage' \| 'Workshops' \| 'Breaks' \| 'Performances'`

### ScheduleItemType
`'talk' \| 'workshop' \| 'break' \| 'performance' \| 'panel'`

### ScheduleItem

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | Yes | Session ID |
| `stage` | `ScheduleStage` | Yes | Stage name |
| `start_time` | `string` | Yes | HH:MM format |
| `end_time` | `string` | Yes | HH:MM format |
| `type` | `ScheduleItemType` | Yes | Session type |
| `title` | `string` | Yes | Session title |
| `speaker_name` | `string \| null` | No | Speaker name |
| `speaker_tagline` | `string \| null` | No | Speaker tagline |
| `bio` | `string \| null` | No | Session description |
| `photo_url` | `string \| null` | No | Speaker photo URL |
| `resource_links` | `Array<{title, url}> \| null` | No | Post-talk resource links |
| `is_visible` | `boolean` | Yes | Whether session is visible |
| `order_index` | `number` | No | Display order |
| `topic_tag` | `string \| null` | No | Optional theme tag (e.g. "AI & Society") |
| `linkedin_url` | `string \| null` | No | Speaker LinkedIn URL |
| `instagram_url` | `string \| null` | No | Speaker Instagram URL |
| `website_url` | `string \| null` | No | Speaker website URL |

### LiveControl

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | Yes | Always "1" (singleton) |
| `delay_minutes` | `number` | Yes | Global stage delay offset |
| `live_banner_message` | `string \| null` | No | Live announcement banner text |
| `active_poll_code` | `string \| null` | No | 4-digit room code |
| `updated_at` | `string` | Yes | ISO timestamp |
| `tickets_mode` | `'off_season' \| 'live' \| 'sold_out'` | No | Remote ticket-sale mode |
| `schedule_v` | `number` | No | Version counter for delta sync (schedule) |
| `bts_v` | `number` | No | Version counter for delta sync (BTS posts) |
| `sponsors_v` | `number` | No | Version counter for delta sync (partners) |

### Ticket

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | Yes | Ticket ID |
| `attendee_email` | `string` | Yes | Attendee email |
| `attendee_name` | `string` | Yes | Attendee name |
| `ticket_type` | `string` | Yes | Ticket type |
| `qr_payload` | `string` | Yes | Eventora QR payload string |
| `status` | `'valid' \| 'used' \| 'cancelled'` | Yes | Ticket status |
| `seat_info` | `string \| null` | No | Seat information |
| `created_at` | `string` | Yes | ISO timestamp |

### BTSPost

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | Yes | Post ID |
| `published_at` | `string` | Yes | ISO timestamp |
| `tag` | `'Behind the Scenes' \| 'Teaser' \| 'Announcement' \| 'Speaker Spotlight'` | Yes | Post category |
| `title` | `string` | Yes | Post title |
| `body` | `string` | Yes | Post body text |
| `image_url` | `string \| null` | No | Post image URL |
| `pinned` | `boolean` | Yes | Whether pinned as hero |
| `is_visible` | `boolean` | Yes | Whether post is visible |

### Partner

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | Yes | Partner ID |
| `name` | `string` | Yes | Partner name |
| `tier` | `'Title' \| 'Platinum' \| 'Gold' \| 'In-Kind' \| 'Community'` | Yes | Sponsor tier |
| `description` | `string` | Yes | Partner description |
| `booth_location` | `string \| null` | No | Booth location |
| `logo_url` | `string` | Yes | Partner logo URL |
| `website_url` | `string \| null` | No | Partner website |
| `order_index` | `number` | Yes | Display order |
| `is_visible` | `boolean` | Yes | Whether visible |

### FAQItem

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | Yes | FAQ ID |
| `question` | `string` | Yes | Question text |
| `answer` | `string` | Yes | Answer text |
| `category` | `'venue' \| 'schedule' \| 'tickets' \| 'accessibility'` | Yes | FAQ category |

### Poll & Voting Types

#### Poll

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | `string` | Yes | Poll ID |
| `room_code` | `string` | Yes | 4-digit room code |
| `question` | `string` | Yes | Poll question |
| `options` | `PollOption[]` | Yes | 2-4 options |
| `status` | `'draft' \| 'open' \| 'closed'` | Yes | Poll status |
| `trigger_home_banner` | `boolean` | Yes | Show on home banner |
| `created_at` | `string` | Yes | ISO timestamp |

#### PollOption

| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | Option ID |
| `text` | `string` | Option text |

#### PollVotePayload

| Field | Type | Description |
|-------|------|-------------|
| `poll_id` | `string` | Poll ID |
| `option_id` | `string` | Selected option ID |
| `voter_id` | `string` | Device UUID or user ID |

#### PollResultSummary

| Field | Type | Description |
|-------|------|-------------|
| `poll_id` | `string` | Poll ID |
| `total_votes` | `number` | Total vote count |
| `counts` | `Record<string, number>` | Option ID → vote count |

### LiveStatusSummary

| Field | Type | Description |
|-------|------|-------------|
| `currentSession` | `ScheduleItem \| null` | Currently happening session |
| `currentSessionIds` | `string[]` | All happening-now session IDs (parallel) |
| `nextSession` | `ScheduleItem \| null` | Next upcoming session |
| `delayMinutes` | `number` | Global delay offset |
| `delayIndicator` | `string \| null` | Human-readable delay text |
| `progressPercent` | `number` | 0-100 progress through current session |

## src/types/database.ts — Supabase Database Types

Auto-generated Supabase types. Key tables:

### Tables

| Table | Primary Key | RLS | Description |
|-------|-------------|-----|-------------|
| `tickets` | `id` (uuid) | Yes | Eventora ticket mirror |
| `schedule_items` | `id` (text) | Yes | CMS schedule sessions |
| `bts_posts` | `id` (text) | Yes | Behind-the-scenes posts |
| `live_control` | `id` (int, check id=1) | Yes | Singleton operational state |
| `polls` | `id` (uuid) | Yes | Stage polls |
| `poll_votes` | `poll_id, voter_id` (unique) | Yes | Attendee votes |
| `device_tokens` | `token` (text) | Yes | Push notification tokens |
| `app_config` | `key` (text) | Yes | Feature flags (demo_mode) |
| `partners` | `id` (text) | Yes | Sponsor partners |

### live_control Table Columns

| Column | Type | Notes |
|--------|------|-------|
| `id` | `int` | Primary key, check constraint `id = 1` |
| `delay_minutes` | `int` | Default 0 |
| `live_banner_message` | `text` | Nullable |
| `active_poll_code` | `varchar(4)` | Nullable |
| `updated_at` | `timestamptz` | Auto-updated |
| `tickets_mode` | `text` | `'off_season' \| 'live' \| 'sold_out'` |
| `schedule_v` | `int` | Version counter for delta sync |
| `bts_v` | `int` | Version counter for delta sync |
| `sponsors_v` | `int` | Version counter for delta sync |

## CSVParseResult

| Field | Type | Description |
|-------|------|-------------|
| `validRows` | `Array<{ attendee_email, attendee_name, ticket_type, qr_payload, eventora_ticket_id?, eventora_order_id?, seat_info? }>` | Parsed valid rows |
| `errors` | `string[]` | Parse errors |
| `totalParsed` | `number` | Total rows parsed |
