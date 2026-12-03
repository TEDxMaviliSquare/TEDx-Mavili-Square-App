# TEDx Companion App - Google Sheets CMS Setup Guide

This Google Sheet acts as the **non-technical Content Management System (CMS)** for the Program and Media teams. Editing this sheet and clicking **Publish** will update all attendee companion apps and auditorium stage displays immediately.

---

## 1. Sheet Setup (3 Required Tabs)

Create a Google Spreadsheet with exactly **3 tabs**:

### Tab 1: `Schedule`
Header row (Row 1):
| id | stage | start_time | end_time | type | title | speaker_name | speaker_tagline | bio | photo_url | is_visible | topic_tag | linkedin_url | instagram_url | website_url |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `sch_01` | `Main Stage` | `09:00` | `09:45` | `break` | Attendee Registration | | | Doors open, coffee bar | | `TRUE` | | | | |
| `sch_02` | `Main Stage` | `10:00` | `10:30` | `talk` | Rethinking Architecture | Dr. Elena Rostova | Spatial Architect | Cognitive spaces talk... | https://... | `TRUE` | `AI & Society` | https://linkedin.com/company/tedx-mavili-square | https://instagram.com/tedxmavili | https://tedx-mavili.com |

**Dropdown Validation Rules:**
- **stage (Column B):** Dropdown from list: `Main Stage, Workshops, Breaks, Performances`
- **type (Column E):** Dropdown from list: `talk, workshop, break, performance, panel`
- **start_time / end_time (Columns C & D):** Format cells as **Plain text** with 24-hour `HH:MM` format (e.g. `09:30` or `14:15`).
- **is_visible (Column K):** Dropdown from list: `TRUE, FALSE`
- **topic_tag (Column L):** Optional theme tag displayed on session cards (e.g. `AI & Society`, `Design`). Leave blank if not applicable.
- **linkedin_url (Column M):** Optional speaker LinkedIn URL. Opens in-app browser when tapped from the Speaker Sheet.
- **instagram_url (Column N):** Optional speaker Instagram URL. Opens in-app browser when tapped from the Speaker Sheet.
- **website_url (Column O):** Optional speaker website URL. Opens in-app browser when tapped from the Speaker Sheet.

---

### Tab 2: `BTS_Feed`
Header row (Row 1):
| id | published_at | tag | title | body | image_url | pinned | is_visible |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `bts_01` | `2026-11-20` | `Behind the Scenes` | Stage Lighting Complete | The auditorium crew calibrated... | https://... | `TRUE` | `TRUE` |
| `bts_02` | `2026-11-20` | `Speaker Spotlight` | Sneak Peek: Dr. Rostova | Dr. Rostova prepared an interactive... | https://... | `FALSE` | `TRUE` |

**Dropdown Validation Rules:**
- **tag (Column C):** Dropdown from list: `Behind the Scenes, Teaser, Announcement, Speaker Spotlight`
- **pinned / is_visible (Columns G & H):** Dropdown from list: `TRUE, FALSE`

---

### Tab 3: `Live_Control`
Header row (Row 1):
| delay_minutes | live_banner_message | tickets_live |
| :--- | :--- | :--- |
| `0` | `Welcome to TEDx! Live Q&A and stage polls are active throughout the day.` | `FALSE` |

- **delay_minutes (Cell A2):** Integer number of minutes the event is running behind (e.g. `15` for 15 minutes behind, `0` for on-time).
- **live_banner_message (Cell B2):** Text banner displayed on all attendee home screens (leave blank to hide).
- **tickets_live (Cell C2):** Set to `TRUE` when ticket sales are open. When `TRUE`, attendees see the login screen to unlock their QR pass. When `FALSE` or blank, they see a pre-sale screen. Can also be forced via `VITE_TICKETS_LIVE=true` at build time.

---

## 2. Installing Google Apps Script

1. In your Google Sheet, click **Extensions → Apps Script**.
2. Replace any existing code in the editor with the complete contents of [`Code.gs`](./Code.gs).
3. Click **Save (Ctrl + S / Cmd + S)** and give the project a name (e.g., `TEDx CMS Publisher`).
4. Reload your Google Spreadsheet. A new menu item will appear: **TEDx App**.

---

## 3. Configuring the Sync Secret

1. Click **TEDx App → ⚙️ Configure Sync Settings**.
2. Enter your Supabase Edge Function URL:
   ```
   https://<your-supabase-project-id>.supabase.co/functions/v1/sync-cms
   ```
3. Enter your `CMS_SYNC_SECRET` (the secret configured in your Supabase project).
4. Click **OK**.

---

## 4. Publishing to Attendee Apps

Whenever the Program team makes changes:
1. Click **TEDx App → 🚀 Publish to Live App**.
2. The script will automatically validate `HH:MM` time formats, stages, tags, and required fields.
3. If any row contains an error (e.g. a typo in start time `9:30 AM`), it will stop and alert you with the exact tab and row number.
4. If validation passes, changes will be pushed atomically to Supabase and become live on all attendee devices and stage displays within seconds.

