# Technical Architecture

## System Overview

The TEDx Companion App is a Capacitor-wrapped React SPA that runs inside a native WebView on Android and iOS. It communicates with Supabase for database, auth, and edge functions, while using Capacitor plugins for native device capabilities.

## Architectural Layers

```
┌─────────────────────────────────────────────────────────────┐
│                    Native Layer (Capacitor 6)               │
│  Status Bar │ Haptics │ Splash │ Browser │ Share │ Keep    │
│  Awake      │ Brightness │ Local Notif │ Push Notif │ App   │
└─────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────┐
│                  WebView (WKWebView / Chrome)               │
│  React 18 + TypeScript + Vite + Tailwind + Framer Motion    │
│  src/config/env.ts (build-time flags)                        │
│  src/mocks/ (demo data, dynamically imported)                │
│  src/data/seed.json (offline fallback data)                  │
└─────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────┐
│              Supabase (DB, Auth, Edge Functions, RPC)       │
│  schedule_items │ live_control │ polls │ poll_votes        │
│  tickets        │ bts_posts    │ partners │ device_tokens   │
│  app_config     │ device_tokens│ edge functions              │
└─────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────┐
│              External: Google Sheets → sync-cms Edge Fn     │
│              External: optimize-media Edge Fn → Storage     │
│              External: Firebase FCM (Android push)          │
│              External: Apple APNs (iOS push — not wired)    │
└─────────────────────────────────────────────────────────────┘
```

## Data Flow

### Schedule Loading (Stale-While-Revalidate + Delta Sync)

```
User opens Schedule
    │
    ▼
ScheduleService.getCachedData()          ← Returns cached immediately
    │                                      (Preferences: tedx_cached_schedule)
    ▼
Render cached UI immediately (< 16ms, no skeleton flash)
    │
    ▼
ScheduleService.refreshFromNetwork()     ← Background fetch
    │
    ▼
Step 1: Fetch live_control (small, ~150 bytes)
    │
    ▼
Step 2: Compare version counters (schedule_v, bts_v, sponsors_v)
    │         against locally cached versions
    ▼
Step 3: ONLY fetch tables whose version changed
    │
    ▼
If fresh data → update cache + re-render
    │
    ▼
If offline/unconfigured → keep showing cached data
```

### Ticket Purchase Flow (Email OTP)

```
TicketScreen: Enter email
    │
    ▼
TicketService.sendEmailOtp(email)
    │
    ├─ Reviewer/demo email → success immediately (no real email sent)
    ├─ No production Supabase → mock success (offline dev)
    └─ Production Supabase → supabase.auth.signInWithOtp()
    │
    ▼
User enters 6-digit code
    │
    ▼
TicketService.verifyEmailOtp(email, code)
    │
    ├─ Reviewer/demo email + '123456' → REVIEWER_DEMO_TICKETS
    ├─ No production Supabase → demo ticket
    └─ Production Supabase → supabase.auth.verifyOtp() → fetchRemoteTickets()
    │
    ▼
Tickets cached to Preferences (tedx_cached_tickets)
    │
    ▼
TicketScreen shows wallet view (QR code, brightness boost, keep-awake)
```

### Ticket Lookup via Custom RPC (Bypasses 2 emails/hour Auth limit)

```
TicketScreen: Enter email
    │
    ▼
TicketService.getTicketByEmail(email)
    │
    ▼
supabase.rpc('get_ticket_by_email', { p_email: ... })
    │
    ▼
SECURITY DEFINER function bypasses RLS
    │
    ▼
Returns matching tickets for local QR generation
    │
    ▼
Tickets cached to Preferences
```

### Poll Voting (Stateless RPC, No WebSockets)

```
PollsScreen: Enter 4-digit room code
    │
    ▼
PollService.getPollByRoomCode(code)      ← Demo poll '4921' or Supabase
    │
    ▼
User selects option → handleCastVote(optionId)
    │
    ▼
PollService.submitVote(pollId, optionId)
    │
    ├─ Local double-vote check (tedx_voted_polls_map)
    ├─ No production Supabase or demo poll → simulated vote
    └─ Production Supabase → supabase.rpc('cast_poll_vote', {...})
    │
    ▼
hapticSuccess() on confirmed vote
    │
    ▼
PollsScreen shows results snapshot
```

### Google Sheets CMS Sync with Image Optimization

```
Google Sheets ('Schedule', 'BTS_Feed', 'Live_Control' tabs)
    │
    ▼
Apps Script 'Publish to Live App' (google-sheets/Code.gs)
    │
    ▼ 1. Optimize images via optimize-media Edge Function
    │    - Speaker photos → avatar preset (400x400, WebP 80)
    │    - BTS images → bts preset (1080px max, WebP 80)
    │    - Deduplication via SHA-256 hash
    │    - Upload to Supabase Storage 'event-media' bucket
    ▼
HTTP POST to Supabase Edge Function: sync-cms
    │
    │  Header: x-cms-secret = CMS_SYNC_SECRET
    │
    ▼
sync-cms validates secret, upserts schedule_items, bts_posts, live_control
    │
    │  Increments version counters (schedule_v, bts_v)
    │
    ▼
App picks up changes via ScheduleService.refreshFromNetwork()
    │
    ▼
Attendees see updated schedule without app update
```

## Native Bridge Architecture

All native capabilities go through `src/services/native.ts` (`NativeService`). This is a deliberate wrapper:

- **Single import point**: All components import from `@/services/native`, not directly from `@capacitor/*`.
- **Graceful degradation**: Every method checks `Capacitor.isNativePlatform()` first. On web, falls back to `navigator.vibrate`, `navigator.share`, `navigator.clipboard`, or `visibilitychange`.
- **Error isolation**: All native calls are wrapped in `try/catch`. A native plugin failure never crashes the React app.
- **Push gating**: `PushNotifications.register()` is behind `VITE_ENABLE_PUSH === 'true'` because the Android native Firebase crash is uncatchable from JavaScript.

## State Management Strategy

No global state library (no Redux, no Zustand, no Context for app-wide state). State is co-located:

- **URL state**: React Router (`/schedule`, `/ticket`, `/bts`, `/polls`, `/info`, `/mod`, `/stage/:code`)
- **Component state**: `useState` within each screen
- **Persistent cache**: `@capacitor/preferences` via `NativeService.storage` (tickets, schedule, BTS feed, partners, voter ID, voted polls, tickets-live, theater mode shown, saved sessions)
- **LocalStorage mirror**: `NativeService.storage.set()` also writes to `localStorage` for synchronous reads on web
- **In-memory mocks**: `src/mocks/` maintains demo data for offline/demo mode
- **Session storage**: `sessionStorage` for Mod Screen passcode (`tedx_mod_passcode`)
- **Bundled fallback**: `src/data/seed.json` contains real offline schedule data (NOT behind `IS_MOCK`)

## Build-Time Configuration (`src/config/env.ts`)

All environment variables are read statically via `import.meta.env.VITE_*` so Vite can dead-code-eliminate mock branches during `vite build`:

| Variable | Type | Default | Purpose |
|----------|------|---------|---------|
| `VITE_SUPABASE_URL` | string | demo fallback | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | string | demo fallback | Supabase anonymous key |
| `VITE_EVENT_DATE` | string | today's date | Event date for reminder scheduling |
| `VITE_ENABLE_PUSH` | boolean | false | Enable Firebase push registration |
| `VITE_TICKETS_LIVE` | boolean | false | Force ticket sales live |
| `VITE_USE_MOCK` | boolean | false | Enable demo/mock code (stripped in production) |

Derived exports:
- `BUILD_TICKETS_LIVE` = `VITE_TICKETS_LIVE === 'true'`
- `IS_MOCK` = `VITE_USE_MOCK === 'true'`
- `ENABLE_PUSH` = `VITE_ENABLE_PUSH === 'true'`

## Mock Isolation

All demo/mock code lives in `src/mocks/` and is loaded **only** via dynamic `import()` inside `if (IS_MOCK)` blocks:

- `src/mocks/polls.ts` — `DEMO_POLL`, `DEMO_SNAPSHOT`, `MOCK_POLLS_DATA`, `MOCK_LIVE_CONTROL`, `MOCK_PUSH_HISTORY`
- `src/mocks/tickets.ts` — `REVIEWER_DEMO_TICKETS`, `REVIEWER_OTP`

In production builds (`VITE_USE_MOCK=false`), Vite statically replaces `import.meta.env.VITE_USE_MOCK` with `false`, and the `if (IS_MOCK)` branches are dead-code-eliminated. Zero mock code ships to users.

## Real Offline Fallback Data

`src/data/seed.json` contains the full fallback schedule and live control. This is **always bundled** (not behind `IS_MOCK`) so fresh installs in Airplane Mode render real content immediately.

## State Management Strategy

No global state library (no Redux, no Zustand, no Context for app-wide state). State is co-located:

- **URL state**: React Router (`/schedule`, `/ticket`, `/bts`, `/polls`, `/info`, `/mod`, `/stage/:code`)
- **Component state**: `useState` within each screen
- **Persistent cache**: `@capacitor/preferences` via `NativeService.storage` (tickets, schedule, BTS feed, partners, voter ID, voted polls, tickets-live, theater mode shown, saved sessions)
- **LocalStorage mirror**: `NativeService.storage.set()` also writes to `localStorage` for synchronous reads on web
- **In-memory mocks**: `src/mocks/` maintains demo data for offline/demo mode
- **Session storage**: `sessionStorage` for Mod Screen passcode (`tedx_mod_passcode`)
- **Bundled fallback**: `src/data/seed.json` contains real offline schedule data

## Animation Philosophy

Framer Motion is used throughout with a consistent design language:

- **Route transitions**: Crossfade with slight vertical shift (`duration: 0.14`, `ease: [0.22, 1, 0.36, 1]`)
- **Tab active state**: `layoutId="nav-active-ring"` shared layout animation between tabs (spring: stiffness 450, damping 32)
- **Card entrance**: `scale: 0.94, y: 16, opacity: 0` → `scale: 1, y: 0, opacity: 1` (spring: stiffness 380, damping 30)
- **Toast/slide**: `y: -16, opacity: 0` → `y: 0, opacity: 1` (spring: stiffness 420, damping 28)
- **Pull-to-refresh slot**: `transition-[height] duration-150 ease-out`

## Color System (Dark Auditorium)

All colors are CSS custom properties in `src/index.css`:

| Variable | Value | Usage |
|----------|-------|-------|
| `--surface-ground` | `#070709` | Deep void black (body background) |
| `--surface-primary` | `#111116` | Card base |
| `--surface-secondary` | `#181822` | Elevated sheets, popovers |
| `--surface-tertiary` | `#242432` | Interactive borders, chip pills |
| `--color-accent` | `#eb0028` | TEDx Red (brand) |
| `--color-accent-hover` | `#ff1a3d` | Accent hover |
| `--color-accent-subtle` | `rgba(235, 0, 40, 0.18)` | Accent background tint |
| `--color-accent-glow` | `rgba(235, 0, 40, 0.35)` | Accent shadow glow |
| `--color-live` | `#10b981` | Live session indicator |
| `--text-primary` | `#f4f4f6` | Primary text |
| `--text-secondary` | `#a1a1aa` | Secondary text |
| `--text-muted` | `#71717a` | Muted text |

## Security Model

- **Row Level Security (RLS)**: All Supabase tables have RLS enabled with public read policies where appropriate.
- **Service role key**: Never in client bundle. Used only by edge functions.
- **Anon key**: Client-side, limited by RLS policies.
- **Push token**: Stored in Preferences, upserted to `device_tokens` with `onConflict: 'token'`.
- **Voter ID**: Device-generated UUID for anti-spam polling (free-tier Supabase).
- **Passcode**: Mod Screen passcode stored in `sessionStorage` (cleared on tab close).
- **Reviewer bypass**: Hardcoded `reviewer@tedx-review.test` / `123456` for Apple Store review. Secured by requiring BOTH email AND token.

## Build-Time vs Runtime Configuration

| Setting | Type | When Read | Change Requires |
|---------|------|-----------|-----------------|
| `VITE_SUPABASE_URL` | Build | `vite build` | Rebuild + `cap sync` |
| `VITE_SUPABASE_ANON_KEY` | Build | `vite build` | Rebuild + `cap sync` |
| `VITE_EVENT_DATE` | Build | `vite build` | Rebuild + `cap sync` |
| `VITE_ENABLE_PUSH` | Build | `vite build` | Rebuild + `cap sync` |
| `VITE_TICKETS_LIVE` | Build | `vite build` | Rebuild + `cap sync` |
| `VITE_USE_MOCK` | Build | `vite build` | Rebuild + `cap sync` |
| `SUPABASE_SERVICE_ROLE_KEY` | Runtime | Edge function invocation | Supabase Dashboard |
| `MOD_CONSOLE_PASSCODE` | Runtime | Edge function invocation | Supabase Dashboard |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Runtime | Edge function invocation | Supabase Dashboard |
| `CMS_SYNC_SECRET` | Runtime | Edge function invocation | Supabase Dashboard |
| `OPTIMIZE_MEDIA_URL` | Runtime | Edge function invocation | Supabase Dashboard / Google Sheets |
| `live_control.tickets_mode` | Runtime | Supabase query at app open | DB update (no rebuild) |
| `app_config.demo_mode` | Runtime | Supabase query at app open | DB update (no rebuild) |
| `live_control.schedule_v` | Runtime | Supabase query at app open | CMS sync (no rebuild) |
| `live_control.bts_v` | Runtime | Supabase query at app open | CMS sync (no rebuild) |
| `live_control.sponsors_v` | Runtime | Supabase query at app open | CMS sync (no rebuild) |

## Performance Optimizations

### Zero-Boot-Skeleton Synchronous Hydration

Cached `schedule`, `bts_posts`, `sponsors`, and `live_control` JSON is mirrored in `localStorage`. React state initializes synchronously using `useState(() => ...)` initializers that read `localStorage` first and fall back to bundled `src/data/seed.json`. The very first paint renders complete content in <16ms with zero blank screens or boot skeletons—even on a brand-new install in Airplane Mode.

### 180ms Delayed Skeleton Threshold (`useDelayedLoading`)

Never flashes Ghost UI skeletons on fast network responses. Wraps async loading states so skeletons render only if a request exceeds 180ms.

### Idle-Time Chunk & Image Preloading (`useIdlePreload`)

After initial Schedule mount, schedules a task via `window.requestIdleCallback` to:
- Dynamically prefetch lazy tab route chunks (`BtsFeed`, `PartnersSheet`)
- Pre-warm the WebView disk cache for the first 8 speaker/BTS `.webp` URLs using `new Image()` with `img.decoding = 'async'`

### Self-Hosted `.woff2` Typography

All font files are bundled locally in `public/fonts/`, declared with `@font-face` and `font-display: swap`, and preloaded via `<link rel="preload" as="font" type="font/woff2" crossorigin>` tags in `index.html`. No external Google Fonts network requests.

### WebView CSS & Layout Stability

- `overscroll-behavior-y: none` on `html, body` (not inherited—also on scroll containers)
- `-webkit-tap-highlight-color: transparent` globally
- `user-select: none` on UI chrome (buttons, nav, cards); `selectable` opt-in for text
- `touch-action: manipulation` on all interactive elements
- `loading="lazy"` + `decoding="async"` on all `` tags
- Explicit aspect-ratio containers (`aspect-square` for avatars, `aspect-video` for BTS photos) to guarantee zero Cumulative Layout Shift (CLS)

### Optimistic UI + Native Haptics

When starring a talk reminder or submitting a poll vote, immediately update React state, persist to `localStorage`, and trigger `Haptics.impact({ style: ImpactStyle.Light })` before executing the background Supabase write (reverting state only on failure).

### App Lifecycle Management

`@capacitor/app` `App.addListener('appStateChange')`:

- **App backgrounded** (`isActive === false`): Pause active countdown `setInterval` timers, close any open Supabase Realtime channels
- **App foregrounded** (`isActive === true`): If less than 60 seconds elapsed since last sync, do nothing. Otherwise, wait a random jitter (`Math.floor(Math.random() * 6000)` ms) before querying `live_control` so 400 attendees unlocking phones simultaneously after a talk do not spike Supabase
