# Supabase Edge Functions

All edge functions live in `supabase/functions/`. They run on Deno and require server-side environment variables set in the Supabase Dashboard.

## Function Overview

| Function | File | Purpose | Auth |
|----------|------|---------|------|
| `sync-cms` | `sync-cms/index.ts` | Google Sheets → Supabase CMS sync | `x-cms-secret` header |
| `send-push-broadcast` | `send-push-broadcast/index.ts` | FCM push broadcast (Android only) | `x-mod-passcode` header |
| `mod-api` | `mod-api/index.ts` | Organizer moderation API | `x-mod-passcode` header |
| `optimize-media` | `optimize-media/index.ts` | Image optimization (WebP conversion) | `x-cms-secret` header |

## Environment Variables Required (Edge Functions)

Set these in Supabase Dashboard → Edge Functions → [function] → Environment Variables:

| Variable | Used By | Description |
|----------|---------|-------------|
| `SUPABASE_URL` | All three | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | All three | Full database admin access |
| `MOD_CONSOLE_PASSCODE` | `mod-api` | Organizer passcode |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | `send-push-broadcast` | FCM service account JSON |
| `CMS_SYNC_SECRET` | `sync-cms`, `optimize-media` | CMS sync / optimize-media authorization |

---

## 1. sync-cms Edge Function

**Purpose**: Receives CMS payload from Google Sheets Apps Script and upserts schedule items, BTS posts, and live control into Supabase.

**Trigger**: Google Sheets "Publish to Live App" menu item → HTTP POST

**Request Body**:
```json
{
  "schedule": [
    {
      "id": "sch_01",
      "stage": "Main Stage",
      "start_time": "09:00",
      "end_time": "09:45",
      "type": "talk",
      "title": "Session Title",
      "speaker_name": "Speaker Name",
      "speaker_tagline": "Title",
      "bio": "Description",
      "photo_url": "https://...",
      "resource_links": [{"title": "Paper", "url": "https://..."}],
      "order_index": 1,
      "is_visible": true,
      "topic_tag": "AI & Society",
      "linkedin_url": "https://linkedin.com/...",
      "instagram_url": "https://instagram.com/...",
      "website_url": "https://..."
    }
  ],
  "bts_feed": [...],
  "live_control": {
    "delay_minutes": 0,
    "live_banner_message": null,
    "active_poll_code": "4921",
    "tickets_mode": "off_season"
  }
}
```

**Headers**:
- `x-cms-secret`: Must match `CMS_SYNC_SECRET`

**Security**: `tickets_mode` must be one of: `'off_season'`, `'live'`, `'sold_out'`. Rejects anything else with HTTP 400.

**Response**:
```json
{
  "success": true,
  "message": "Google Sheets CMS synced successfully.",
  "synced_at": "2026-...",
  "counts": {
    "schedule": 11,
    "bts": 5,
    "live_control_synced": true
  }
}
```

**Google Sheets Integration**: `google-sheets/Code.gs` contains the Apps Script that reads the 'Schedule', 'BTS_Feed', and 'Live_Control' sheets and POSTs to this endpoint.

## 2. send-push-broadcast Edge Function

**Purpose**: Sends push notifications via Firebase Cloud Messaging (FCM) HTTP v1.

**Trigger**: Mod Screen "Push" tab → `ModService.sendPushBroadcast(title, body)`

**Request Body**:
```json
{
  "title": "TEDx Update",
  "body": "Session starting in 10 minutes"
}
```

**Headers**:
- `x-mod-passcode`: Must match `MOD_CONSOLE_PASSCODE`

**Android Push Flow**:
1. App calls `PushNotifications.register()` → FCM token
2. Token upserted to `device_tokens` table
3. `send-push-broadcast` mints OAuth2 token from `FIREBASE_SERVICE_ACCOUNT_JSON`
4. Sends FCM HTTP v1 request to all device tokens

**iOS Limitation**: This function uses FCM only. iOS uses APNs and cannot receive FCM messages. iOS remote push requires a separate APNs provider implementation (not currently wired).

**Environment**: `FIREBASE_SERVICE_ACCOUNT_JSON` must be the full service account JSON.

## 3. mod-api Edge Function

**Purpose**: Organizer moderation API for polls, stage delay, push broadcast, and Eventora ticket import.

**Actions**:

| Action | Description | Required Params |
|--------|-------------|-----------------|
| `verify_passcode` | Verify organizer passcode | None (header-based) |
| `get_polls` | Fetch all polls with vote counts | None |
| `create_poll` | Create new poll | `question`, `options`, `trigger_home_banner` |
| `update_poll_status` | Change poll status/banner | `poll_id`, `status`, `trigger_home_banner` |
| `delete_poll` | Delete poll | `poll_id` |
| `reset_poll_votes` | Reset vote counts | `poll_id` |
| `simulate_vote` | Demo vote simulation | `poll_id`, `option_id?` |
| `update_live_control` | Set delay + banner | `delay_minutes`, `live_banner_message` |
| `get_push_history` | Fetch push history | None |
| `bulk_upsert_tickets` | Bulk insert Eventora tickets | `tickets` array |

**Headers**:
- `x-mod-passcode`: Must match `MOD_CONSOLE_PASSCODE`

**Authentication**: Fail-closed — if `MOD_CONSOLE_PASSCODE` is not set or doesn't match, returns 401 `{"success": false, "error": "Invalid or missing organizer passcode."}`.

**Database Access**: Uses service role key (`SUPABASE_SERVICE_ROLE_KEY`) for privileged operations.

## 4. optimize-media Edge Function

**Purpose**: Receives image URLs from Google Sheets CMS sync, converts them to WebP format, uploads to Supabase Storage, and returns public URLs.

**Trigger**: Google Sheets "Publish to Live App" → `Code.gs` → HTTP POST

**Request Body**:
```json
{
  "sourceUrl": "https://drive.google.com/file/d/abc123/view",
  "bucketPath": "speakers/speaker-name-abc123.webp",
  "preset": "avatar"
}
```

**Presets**:

| Preset | Max Width | Max Height | Format | Quality | Use Case |
|--------|-----------|------------|--------|---------|----------|
| `avatar` | 400px | 400px | Lossy WebP | 80 | Speaker avatars (~45-65 KB) |
| `bts` | 1080px | - | Lossy WebP | 80 | BTS feed photos (~150-220 KB) |
| `sponsor` | 500px | - | Lossless WebP | 100 | Sponsor logos (alpha preserved) |

**Google Drive URL Normalization**:
Automatically converts Google Drive sharing URLs to direct download URLs:
- Input: `https://drive.google.com/file/d/abc123/view?usp=sharing`
- Output: `https://drive.google.com/uc?export=download&id=abc123`
- Also handles: `https://drive.google.com/open?id=abc123`

**Deduplication**:
Computes a SHA-256 hash of the source URL (first 8 hex chars) as the filename. Checks if the file already exists in Supabase Storage; if found, returns the existing public URL immediately without downloading/encoding.

**Response**:
```json
{
  "success": true,
  "publicUrl": "https://xxx.supabase.co/storage/v1/object/public/event-media/speakers/abc123.webp",
  "deduped": false
}
```

Or on error:
```json
{
  "success": false,
  "error": "Failed to download image: 404"
}
```

**Google Sheets Integration**: `google-sheets/Code.gs` calls `optimizeImage()` for speaker photos (`avatar` preset) and BTS images (`bts` preset) before dispatching to `sync-cms`.

## Setup Steps

### 1. Create Supabase Storage Bucket

```sql
-- Run in Supabase SQL Editor
INSERT INTO storage.buckets (id, name, public)
VALUES ('event-media', 'event-media', true);
```

### 2. Deploy Edge Functions

```bash
npx supabase functions deploy optimize-media
npx supabase functions deploy sync-cms
npx supabase functions deploy send-push-broadcast
npx supabase functions deploy mod-api
```

### 3. Set Environment Variables in Supabase Dashboard

Go to Edge Functions → [function] → Environment Variables:

| Variable | Functions | Purpose |
|----------|-----------|-------------|
| `SUPABASE_URL` | All | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | All | Full database admin access |
| `MOD_CONSOLE_PASSCODE` | `mod-api` | Organizer passcode |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | `send-push-broadcast` | FCM service account JSON |
| `CMS_SYNC_SECRET` | `sync-cms`, `optimize-media` | CMS sync / optimize-media authorization |

### 4. Configure Google Sheets

1. Open the Google Sheet
2. Click **TEDx App → ⚙️ Configure Sync Settings**
3. Enter `SUPABASE_CMS_URL`, `CMS_SYNC_SECRET`, and `OPTIMIZE_MEDIA_URL`
4. Click **OK**

### 5. Publish

1. Add images to your Google Sheet columns:
   - Schedule → Column J (photo_url) — speaker avatars (avatar preset)
   - BTS_Feed → Column F (image_url) — BTS photos (bts preset)
2. Click **TEDx App → 🚀 Publish to Live App**
3. Images are optimized via `optimize-media` and stored in Supabase Storage; WebP URLs are stored in the database

## Verification Checklist

- [ ] `npm run build` compiles with zero errors
- [ ] `optimize-media` Edge Function converts JPEG/PNG to `.webp`
- [ ] Google Drive URLs are normalized to direct download URLs
- [ ] Already-hashed files are skipped (deduplication works)
- [ ] Supabase Storage `event-media` bucket contains `.webp` files
- [ ] Database `schedule_items.photo_url` contains `.webp` URLs
- [ ] BTS feed images load as WebP in the app
