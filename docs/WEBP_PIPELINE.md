# WebP Image Compression Pipeline

## Overview

The WebP image compression pipeline automatically converts speaker photos, BTS feed images, and sponsor logos from Google Sheets into optimized WebP format before storing them in Supabase Storage. This reduces bandwidth, improves load times on mobile devices, and ensures consistent image quality across all attendee phones.

## Why WebP?

- **Android System WebView does not support JPEG XL (`.jxl`)** — we explicitly avoid `.jxl`
- **WebP is natively supported** on both Android WebView and iOS Safari
- **WebP lossless** preserves alpha transparency for sponsor logos
- **WebP lossy** at quality 80 achieves 60-70% size reduction vs JPEG with comparable visual quality

## Pipeline Architecture

```
Google Sheets CMS
      │
      ▼ (Publish)
┌─────────────────┐      ┌──────────────────┐      ┌─────────────────┐
│   Code.gs       │─────►│  sync-cms        │─────►│  Supabase DB    │
│  (Apps Script)  │      │   Edge Function  │      │  (metadata only)│
└─────────────────┘      └──────────────────┘      └─────────────────┘
                            │
                            ▼ (image URLs)
                    ┌─────────────────┐
                    │ optimize-media  │
                    │   Edge Function │
                    └─────────────────┘
                            │
                            ▼ (download + convert)
                    ┌─────────────────┐      ┌─────────────────┐
                    │   Google Drive  │─────►│ Supabase Storage│
                    │   (original)    │      │   (event-media)   │
                    └─────────────────┘      │   (.webp files)   │
                                             └─────────────────┘
                            │
                            ▼ (returns public URL)
                    ┌─────────────────┐
                    │  sync-cms       │─────►│  Supabase DB    │
                    │  (stores URL)   │─────►│  (image_url col)  │
                    └─────────────────┘      └─────────────────┘
```

## Edge Function: `optimize-media`

**File**: `supabase/functions/optimize-media/index.ts`

### Purpose
Downloads images from source URLs (including Google Drive), converts them to WebP at preset quality levels, and uploads them to Supabase Storage with 1-year cache headers.

### Input
```json
{
  "sourceUrl": "https://drive.google.com/file/d/abc123/view",
  "bucketPath": "speakers/speaker-name-abc123.webp",
  "preset": "avatar"
}
```

### Presets

| Preset | Max Width | Max Height | Format | Quality | Use Case |
|--------|-----------|------------|--------|---------|----------|
| `avatar` | 400px | 400px | Lossy WebP | 80 | Speaker avatars (~45-65 KB) |
| `bts` | 1080px | - | Lossy WebP | 80 | BTS feed photos (~150-220 KB) |
| `sponsor` | 500px | - | Lossless WebP | 100 | Sponsor logos (alpha preserved) |

### Google Drive URL Normalization

The function automatically converts Google Drive sharing URLs to direct download URLs:
- Input: `https://drive.google.com/file/d/abc123/view?usp=sharing`
- Output: `https://drive.google.com/uc?export=download&id=abc123`
- Also handles: `https://drive.google.com/open?id=abc123`

### Deduplication

Before downloading and encoding, the function checks if the file already exists in Supabase Storage:
1. Computes a SHA-256 hash of the source URL (first 8 hex chars)
2. Checks `event-media` bucket for existing file at `bucketPath`
3. If found, returns the existing public URL immediately (no download/encode)
4. If not found, downloads, encodes, and uploads

### Response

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

## Google Sheets Integration (`Code.gs`)

The `publishToLiveApp()` function in `google-sheets/Code.gs` now calls `optimizeImage()` for every image URL before dispatching to `sync-cms`:

### Speaker Photos (`avatar` preset)
```javascript
let photo_url = row[9] ? String(row[9]).trim() : null;
if (photo_url) {
    photo_url = await optimizeImage(photo_url, 'avatar');
}
```

### BTS Feed Images (`bts` preset)
```javascript
let image_url = row[5] ? String(row[5]).trim() : null;
if (image_url) {
    image_url = await optimizeImage(image_url, 'bts');
}
```

### Sponsor Logos (`sponsor` preset)
If sponsor logos are added to the Schedule sheet in the future, they would use `optimizeImage(image_url, 'sponsor')`.

### `optimizeImage()` Helper

```javascript
async function optimizeImage(sourceUrl, preset) {
    const props = PropertiesService.getScriptProperties();
    const optimizeUrl = props.getProperty('OPTIMIZE_MEDIA_URL');
    const syncSecret = props.getProperty('CMS_SYNC_SECRET');
    
    if (!optimizeUrl || !syncSecret || !sourceUrl) {
        return sourceUrl; // Return original if not configured
    }
    
    // Derive bucket path from URL hash for dedup
    const urlHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sourceUrl)
        .map(b => ('0' + (b & 0xFF).toString(16)).slice(-2))
        .join('')
        .substring(0, 12);
    
    const presetDir = preset === 'avatar' ? 'speakers' : preset === 'bts' ? 'bts' : 'partners';
    const bucketPath = `${presetDir}/${urlHash}.webp`;
    
    const response = UrlFetchApp.fetch(optimizeUrl, {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-cms-secret': syncSecret },
        payload: JSON.stringify({ sourceUrl, bucketPath, preset }),
        muteHttpExceptions: true,
    });
    
    const result = JSON.parse(response.getContentText());
    if (result.success && result.publicUrl) {
        return result.publicUrl;
    }
    
    Logger.warn('[OptimizeMedia] Failed: ' + result.error);
    return sourceUrl; // Fallback to original URL on failure
}
```

## Environment Variables

| Variable | Purpose | Where to Set |
|----------|---------|-------------|
| `OPTIMIZE_MEDIA_URL` | Optimize media edge function URL | Google Sheets script properties |
| `CMS_SYNC_SECRET` | Shared secret for auth | Google Sheets script properties |
| `SUPABASE_URL` | Supabase project URL | Supabase Edge Function env |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key | Supabase Edge Function env |

## Setup Steps

### 1. Create Supabase Storage Bucket

```sql
-- Run in Supabase SQL Editor
INSERT INTO storage.buckets (id, name, public)
VALUES ('event-media', 'event-media', true);
```

### 2. Deploy Edge Function

```bash
npx supabase functions deploy optimize-media
```

### 3. Set Environment Variables in Supabase Dashboard

Go to Edge Functions → `optimize-media` → Environment Variables:
- `SUPABASE_URL` = your Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` = your service role key

### 4. Configure Google Sheets

1. Open the Google Sheet
2. Click **TEDx App → ⚙️ Configure Sync Settings**
3. Enter the `optimize-media` edge function URL:
   `https://<your-project>.supabase.co/functions/v1/optimize-media`
4. Enter the same `CMS_SYNC_SECRET`
5. Click **OK**

### 5. Publish

1. Add images to your Google Sheet columns:
   - Schedule → Column J (photo_url) — speaker avatars
   - BTS_Feed → Column F (image_url) — BTS photos
2. Click **TEDx App → 🚀 Publish to Live App**
3. Images are optimized and stored in Supabase Storage; URLs are stored in the database

## Verification Checklist

- [ ] `npm run build` compiles with zero errors
- [ ] `optimize-media` Edge Function converts JPEG/PNG to `.webp`
- [ ] Google Drive URLs are normalized to direct download URLs
- [ ] Already-hashed files are skipped (deduplication works)
- [ ] Supabase Storage `event-media` bucket contains `.webp` files
- [ ] Database `schedule_items.photo_url` contains `.webp` URLs
- [ ] BTS feed images load as WebP in the app
