# TEDx Companion App - Documentation Hub

## Overview

The TEDx Companion App is a native mobile companion application for TEDx Mavili Square events. Built with React 18, TypeScript, Vite, Capacitor 6, Tailwind CSS, and Framer Motion, it delivers a dark-themed "auditorium" experience for attendees: event schedule, ticket/wallet with Eventora QR passes, behind-the-scenes feed, live stage polling, speaker sheets, event info, and an organizer moderation panel.

## Documentation Index

| Document | Description |
|----------|-------------|
| [ARCHITECTURE.md](ARCHITECTURE.md) | System architecture, data flow, security model, build-time vs runtime configuration |
| [SCREENS.md](SCREENS.md) | Screen-by-screen documentation (Schedule, Ticket, BTS Feed, Polls, Info, Mod, Stage Projector) |
| [SERVICES.md](SERVICES.md) | All service modules: NativeService, ScheduleService, TicketService, PollService, PushService, reminders, FeedService, ModService, backStack |
| [HOOKS.md](HOOKS.md) | React hooks: usePullToRefresh, useDelayedLoading, useIdlePreload |
| [TYPES.md](TYPES.md) | TypeScript type definitions: ScheduleItem, LiveControl, Ticket, BTSPost, Partner, Poll, etc. |
| [SUPABASE.md](SUPABASE.md) | Database schema, migrations, RLS policies, seed data, Edge Functions |
| [EDGE_FUNCTIONS.md](EDGE_FUNCTIONS.md) | Supabase Edge Functions: sync-cms, send-push-broadcast, mod-api, optimize-media |
| [WEBP_PIPELINE.md](WEBP_PIPELINE.md) | **New** - WebP image compression pipeline: Google Sheets → Edge Function → Supabase Storage |
| [ANDROID.md](ANDROID.md) | Android configuration, build instructions, known issues |
| [IOS.md](IOS.md) | iOS configuration, build instructions, APNs push setup |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Build pipeline, deployment checklist, CMS content updates, migration steps |
| [SECRETS.md](SECRETS.md) | Secret handling, environment variables, security best practices |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | Common issues and fixes |
| [API_REFERENCE.md](API_REFERENCE.md) | Complete API reference for all hooks and services |

## Tech Stack

| Layer | Technology | Version | Purpose |
|-------|-----------|---------|---------|
| UI Framework | React | 18.3.1 | Component framework |
| Language | TypeScript | 5.7.3 | Type safety |
| Build Tool | Vite | 5.4.21 | Dev server + production bundler |
| Mobile Runtime | Capacitor | 6.2.0 | WebView native wrapper (Android, iOS) |
| Styling | Tailwind CSS | 3.4.17 | Utility-first CSS |
| Animation | Framer Motion | 14.14.0 | Layout + spring transitions |
| Icons | Lucide React | 0.475.0 | SVG icon set |
| Routing | React Router DOM | 6.29.0 | Client-side routing |
| Database | Supabase JS | 2.48.1 | Realtime DB, Auth, Edge Functions, RPC |
| Storage | Capacitor Preferences | 6.0.3 | Key-value offline cache |
| Image Processing | @jsquash/resize, @jsquash/webp | Latest | WebP compression in Edge Functions |

## Core Philosophy

- **Dark auditorium first**: Every surface, status bar, and system bar is dark (`#000000`/`#070709`). Light-on-dark is the default.
- **Zero clutter**: No permanent refresh buttons, status badges, or chrome. Pull-to-refresh is ephemeral and only active at scroll top.
- **Offline-first**: Stale-while-revalidate everywhere. `@capacitor/preferences` caches schedule, tickets, BTS feed, partners, tickets-live toggle, and voter ID. Works in Airplane Mode.
- **Native feel**: Capacitor plugins for haptics, status bar, splash screen, local notifications, browser, share, screen brightness, keep-awake, keyboard, and app lifecycle.
- **Zero mock code in production**: All demo/mock code is isolated in `src/mocks/` and loaded dynamically via `import()` only when `VITE_USE_MOCK=true`. Production builds contain zero demo code.

## Capacitor Plugins (all have iOS + Android support)

| Plugin | Package | Used For |
|--------|---------|----------|
| App | `@capacitor/app` | Android back-gesture stack, app lifecycle |
| Browser | `@capacitor/browser` | Speaker social links (in-app browser) |
| Haptics | `@capacitor/haptics` | Impact + notification haptics |
| Keyboard | `@capacitor/keyboard` | iOS keyboard resize, Android adjustResize |
| Local Notifications | `@capacitor/local-notifications` | 10-min talk reminders (on-device, no Firebase) |
| Push Notifications | `@capacitor/push-notifications` | FCM (Android) / APNs (iOS) remote push — gated behind `VITE_ENABLE_PUSH` |
| Preferences | `@capacitor/preferences` | Key-value offline storage |
| Share | `@capacitor/share` | Native share sheet |
| Screen Brightness | `@capacitor-community/screen-brightness` | Boost to 100% for QR scanning |
| Keep Awake | `@capacitor-community/keep-awake` | Prevent screen dim during ticket scan |
| Splash Screen | `@capacitor/splash-screen` | Native launch screen |
| Status Bar | `@capacitor/status-bar` | Dark status bar, `#000000` background |

## Getting Started

### Prerequisites

- Node.js 22+
- Android Studio (for Android builds)
- macOS + Xcode (for iOS builds — iOS cannot be built on Windows/Linux)

### Installation

```bash
cd "G:\TEDx app"
npm install
```

### Development (Web)

```bash
npm run dev          # Vite dev server on port 3000
```

### Demo Mode

```bash
VITE_USE_MOCK=true npm run dev   # Runs with all mock data
```

### Production Build

```bash
npm run build        # tsc -b && vite build
```

### Android

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
npx cap open android
```

### iOS (macOS only)

```bash
npm run build
npx cap add ios           # First time only
npx cap sync ios          # Copy assets + pod install
npx cap open ios          # Open in Xcode
```

### Environment Setup

```bash
cp .env.example .env
# Edit .env with your actual values — NEVER commit .env
```

## Known Issues & Workarounds

1. **Android push crash on grant**: If `VITE_ENABLE_PUSH` is not `true` and Firebase (`google-services.json` + `FirebaseApp.initializeApp`) is not configured, calling `PushNotifications.register()` throws an uncaught native `IllegalStateException`. Fix: keep `VITE_ENABLE_PUSH=false` until Firebase is wired.

2. **Android `setStatusBarColor` no-op on Android 15/16**: Edge-to-edge enforcement makes native status bar color setting a no-op. Dark native theme + `viewport-fit=cover` + safe-area CSS variables handle this.

3. **iOS push uses APNs, not Firebase**: iOS remote push requires Apple Developer Push Notifications capability + APNs `.p8` key. The `send-push-broadcast` edge function is FCM-only (Android). iOS users will not receive remote push until an APNs provider path is added.

4. **Mod Screen passcode**: Demo passcodes `tedx2026`/`admin` work offline. In production, set `MOD_CONSOLE_PASSCODE` in Supabase edge function env.

5. **No `.env` file exists**: Only `.env.example`. Create `.env` locally and never commit it.

## Disabling Demo Mode After App Store Review

To switch off demo/polish features after Apple review:

1. Set `VITE_SUPABASE_URL` to your real Supabase project URL
2. Set `VITE_USE_MOCK=false` (default) — this strips all mock code from production builds
3. Set `VITE_TICKETS_LIVE=false` (default) — pre-sale mode
4. Set `app_config.demo_mode = 'false'` in Supabase — hides reviewer demo buttons
5. Rebuild: `npm run build && npx cap sync android`
6. **Critical**: Also set `MOD_CONSOLE_PASSCODE` in Supabase Edge Functions → mod-api → Environment Variables, or the Mod Screen will fail with 401
