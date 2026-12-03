# Screen-by-Screen Documentation

## Route Map

| Route | Screen | Auth Required | Description |
|-------|--------|---------------|-------------|
| `/` | → `/schedule` | No | Redirect to schedule |
| `/schedule` | ScheduleScreen | No | Main timeline with live status, filters, reminders |
| `/ticket` | TicketScreen | No | Email OTP login, QR wallet, pre-sale view |
| `/bts` | BTSFeedScreen | No | Behind-the-scenes feed with bookmarks and lightbox |
| `/polls` | PollsScreen | No | Room code entry, voting, results |
| `/info` | InfoScreen | No | Wi-Fi, venue, FAQs, partners |
| `/mod` | ModScreen | Yes (passcode) | Organizer moderation panel |
| `/stage/:code` | StageProjectorScreen | No | 4-digit room code projector view |
| `*` | → `/schedule` | No | Fallback redirect |

## Shared Shell (App.tsx)

The `AttendeeLayout` shell provides:
- **Sticky header**: TEDx logo + desktop-only `/mod` and `/stage/4921` quick links (hidden on native)
- **Main content**: `<main id="app-scroll" className="flex-1 pb-28 overflow-y-auto overscroll-y-none" style={{ minHeight: 0 }}>` — the real scroll container for pull-to-refresh
- **Bottom dock**: VisionOS-style floating glass capsule with 5 tabs (Schedule, My Ticket, BTS Feed, Polls, Info). `bottom-dock` class applies safe-area bottom padding.
- **Foreground notification banner**: Toast shown at top when a push notification arrives while app is open
- **Android back-gesture**: `App.addListener('backButton')` — closes open overlays (LIFO via `BackStack`), then history back, then `exitApp()`
- **Notification deep link bridge**: `NotificationRouterBridge` listens for lock-screen notification taps and navigates to `/schedule?sessionId=...`

## ScheduleScreen

**File**: `src\screens\ScheduleScreen.tsx`

### Purpose
Main event timeline. Shows sessions grouped by time slot, with parallel session grouping, live status ("Happening Now"), stage filters, reminder toggles, and live banner.

### State
| State | Type | Purpose |
|-------|------|---------|
| `items` | `ScheduleItem[]` | All schedule sessions |
| `control` | `LiveControl` | Live control state (delay, banner, poll code, tickets_live) |
| `activeFilter` | `ScheduleFilter` | Current stage filter ('All', 'My Lineup', stages) |
| `selectedItem` | `ScheduleItem \| null` | Currently open speaker sheet |
| `bannerDismissed` | boolean | Live announcement banner dismissed |
| `nowTime` | Date | Live clock (updated every 30s) |
| `savedSessionIds` | `Set<string>` | Saved reminder session IDs |
| `toastMessage` | string \| null | Reminder toast message |
| `pullToRefresh` | `UsePullToRefreshResult` | Pull-to-refresh hook state |

### Key Behaviors

1. **Live status computation**: `ScheduleService.computeLiveStatus()` determines which session is "Happening Now" based on current time + `delay_minutes`. Shows emerald "Live" pill and progress percent.
2. **Live announcement banner**: `control.live_banner_message` shown as a red gradient banner with dismiss button.
3. **Delay indicator**: Amber pill shown when `delay_minutes != 0`.
4. **Stage filter pills**: Horizontal scrollable pills. Shared layout animation (`layoutId="schedule-filter-pill"`) slides the active highlight between pills. Light `ImpactStyle.Light` haptic on filter change.
5. **Reminder toggle**: Bell icon on each card. `toggleSessionReminder()` saves to `tedx_saved_session_ids` and schedules a local notification 10 min before. Light haptic on toggle.
6. **My Lineup filter**: Shows only saved sessions. Pill shows count badge.
7. **Topic tag**: Optional `topic_tag` rendered as a small muted chip next to the stage label.
8. **Parallel slot grouping**: Sessions at the same time are grouped in a bordered container with "N parallel sessions" header.
9. **Lock-screen deep link**: `?sessionId=...` opens the speaker sheet automatically.
10. **Theater Mode reminder**: Dismissible banner shown once on first app open (persisted as `tedx_theater_mode_shown`), auto-dismisses after 6s.

### Pull-to-Refresh Integration

The Schedule screen is the scroll container for `usePullToRefresh`:
- `scrollRef` attached to `<main id="app-scroll">`
- Handlers attached to `onTouchStart`, `onTouchMove`, `onTouchEnd`, `onTouchCancel`
- Only activates when `scrollTop === 0`
- `fetchSchedule()` calls `ScheduleService.refreshFromNetwork()`
- Feedback: "Updated just now" (network) or "Offline • Saved schedule" (cache fallback)

### SpeakerSheet Integration

`SpeakerSheet` is rendered **outside** the scrollable `<main>` so its drag gesture isn't hijacked by pull-to-refresh. It receives `selectedItem` and closes via `setSelectedItem(null)`.

---

## TicketScreen

**File**: `src\screens\TicketScreen.tsx`

### Purpose
Ticket wallet with Eventora QR code. Three views based on ticket-sale mode and cached pass state.

### View Resolution (`resolveTicketView`)

```
if (hasCachedPass) → 'wallet'          // Never lock out ticket holders
else if (VITE_TICKETS_LIVE === true) → 'login'   // Build flag forces live
else if (remoteTicketsLive === true) → 'login'   // Remote Supabase toggle
else → 'presale'
```

### Views

#### 1. Pre-Sale View (`view === 'presale'`)
Shown when tickets are not live and no cached pass exists.
- "Pre-Sales Are On" heading
- Explanation text about entering Eventora email when box office opens
- **Static reviewer bypass button** (always visible in pre-sale): "Apple Store Reviewer Demo Login" → `handleOneTapReviewerAccess()`

#### 2. Login View (`view === 'login'`)
Shown when tickets are live and no cached pass exists.
- Email input + "Send 6-Digit Code" button
- OTP input (6 chars) + "Unlock My Ticket" button
- Error message display
- Reviewer demo button (gated by `demoMode`)

#### 3. Wallet View (`view === 'wallet'`)
Shown when a cached pass exists (tickets.length > 0).
- **QR Code**: Pure white container for scanner lock. `QRCodeSVG` with `qr_payload`.
- **Brightness boost**: `NativeService.boostBrightnessForTicket()` when tickets visible; `restoreBrightnessAfterTicket()` on exit.
- **Keep Awake**: `KeepAwake.keepAwake()` while tickets visible; `allowSleep()` on exit (prevents screen dim during scan).
- **Ticket carousel**: Swipe between multiple tickets. Pagination dots.
- **Ticket details**: Attendee name, ticket type, seat info, "OFFICIAL ADMISSION PASS" tag.
- **Sign out**: Clears tickets, email, and `tedx_tickets_live_remote` cache.

### Demo/Reviewer Bypass
- `handleOneTapReviewerAccess()`: Sets email `reviewer@tedx-review.test`, OTP `123456`, calls `verifyEmailOtp()`.
- `verifyEmailOtp()`: Requires **BOTH** reviewer email AND `123456` token. Returns `REVIEWER_DEMO_TICKETS` (2 pre-seeded VIP/GA tickets).
- `sendEmailOtp()`: Returns success immediately for reviewer/demo emails (no real email sent).

---

## BTSFeedScreen

**File**: `src\screens\BTSFeedScreen.tsx`

### Purpose
Behind-the-scenes feed with pinned hero post, regular story cards, category filters, bookmarks, and photo lightbox.

### State
| State | Type | Purpose |
|-------|------|---------|
| `posts` | `BTSPost[]` | All BTS posts |
| `activeCategory` | `FilterCategory` | 'all', 'Behind the Scenes', 'Speaker Spotlight', 'Announcement', 'Teaser', 'saved' |
| `activeImage` | object \| null | Currently opened photo lightbox |
| `expandedPostIds` | `Set<string>` | Expanded accordion post IDs |
| `bookmarkedIds` | `Set<string>` | Bookmarked post IDs |
| `toastMessage` | string \| null | Bookmark toast |
| `bouncingBookmarkId` | string \| null | Currently bouncing bookmark icon |

### Key Behaviors

1. **Category filter capsule**: VisionOS floating pills. Light haptic on category change.
2. **Pinned hero**: First post with `pinned: true` shown as a large hero card with gradient overlay.
3. **Bookmarking**: Amber bookmark icon. `toggleBookmark()` saves to `tedx_bts_bookmarks` (Preferences + localStorage fallback). Light haptic (changed from medium to light per polish spec). Bounce animation on tap.
4. **Photo lightbox**: Tapping a post image opens `ImageModal` with fullscreen view, share, download, and close. Back-gesture aware on Android.
5. **Expandable text**: Posts longer than 180 chars show "Read full story" accordion.
6. **Empty state**: "No Saved Stories" or "No Stories in this Topic" with "View All Stories" button.
7. **Share**: `NativeService.shareContent()` native share or clipboard fallback.

---

## PollsScreen

**File**: `src\screens\PollsScreen.tsx`

### Purpose
Live stage polling. Enter 4-digit room code, vote, view results.

### State
| State | Type | Purpose |
|-------|------|---------|
| `activePoll` | `Poll \| null` | Currently active poll |
| `roomCodeInput` | string | User-entered room code |
| `votedOptionId` | string \| null | User's voted option (prevents double-vote) |
| `resultsSnapshot` | `PollResultSummary \| null` | Poll results |
| `loading` | boolean | Loading state |
| `errorMessage` | string \| null | Error display |
| `shakeError` | boolean | Error shake animation |

### Key Behaviors

1. **Room code entry**: 4-digit code input. `getPollByRoomCode()` fetches poll (demo poll '4921' if no Supabase).
2. **Vote check on mount**: `checkVoteStatus()` checks `hasVotedInPoll()` and loads results if already voted.
3. **Casting vote**: `handleCastVote()` → `PollService.submitVote()`. Light haptic on press, `hapticSuccess()` on confirmed vote (inside service). Double-vote prevented locally via `tedx_voted_polls_map`.
4. **Results polling**: After voting, fetches `getPollResultsSnapshot()` every 4s while voted.
5. **Exit poll**: Clears all poll state.

### Demo Poll
Room code `4921` always returns the demo poll when no production Supabase is configured. Results are a static snapshot that increments on simulated votes.

---

## InfoScreen

**File**: `src\screens\InfoScreen.tsx`

### Purpose
Event guide: Wi-Fi credentials, venue location, FAQs, partners.

### Key Behaviors

1. **Wi-Fi copy**: "unchartedhorizons" password. `hapticSuccess()` on copy. Shows "Copied" state for 2s.
2. **FAQ accordion**: Toggle FAQ items. Light haptic on toggle.
3. **Partners**: Displayed with tier badges, logos, booth locations, website links.
4. **Venue link**: Google Maps link for Grand Theater & Conference Center.

---

## ModScreen (Organizer Panel)

**File**: `src\screens\ModScreen.tsx`

### Purpose
Organizer control panel for polls, stage delay, push broadcasts, and Eventora ticket CSV import. **Passcode protected**.

### Passcode Flow

1. User enters 4-6 digit passcode
2. `ModService.verifyPasscode(pin)`:
   - **Offline/demo** (no Supabase): Accepts `tedx2026` or `admin`
   - **Production**: Calls `mod-api` edge function with `x-mod-passcode` header. Edge function compares against `MOD_CONSOLE_PASSCODE` env var.
3. On success: passcode stored in `sessionStorage` (`tedx_mod_passcode`), `isAuthenticated = true`
4. On failure: error message displayed

### Tabs

| Tab | Features |
|-----|----------|
| **Polls** | Create poll (question + 2-4 options), update status (draft/open/closed), trigger home banner, delete, reset votes, simulate vote |
| **Stage Delay** | Set `delay_minutes` and `live_banner_message` on `live_control` |
| **Push** | Send push broadcast (title + body) via `send-push-broadcast` edge function. View history. |
| **Eventora** | Upload Eventora CSV export. Parse attendees. Bulk upsert tickets via `mod-api` (batches of 100). Progress indicator. |

### Offline Mode
When no production Supabase:
- Polls use `mockPollsData` (2 pre-seeded polls)
- Live control uses `mockLiveControl`
- Push uses `mockPushHistory` (fake "delivered: 1250")
- CSV import simulates processing with progress bar
- Passcode accepts `tedx2026` or `admin`

---

## StageProjectorScreen

**File**: `src\screens\StageProjectorScreen.tsx`

### Purpose
4-digit room code display for the auditorium stage screen. Shows the active poll code so attendees can enter it.

**Note**: This is a lazy-loaded route accessible at `/stage/:code`. The `:code` parameter is the room code.

---

## ImageModal

**File**: `src\components\ImageModal.tsx`

### Purpose
Fullscreen photo lightbox for BTS feed images.

### Features
- Fullscreen black background (`bg-black/95`, `backdrop-blur-2xl`)
- Share photo (native share or clipboard)
- Download full resolution
- Close button + tap-to-close + Escape key
- **Android back-gesture**: Registered with `BackStack` so back button closes lightbox before anything else
- `data-no-ptr` attribute to prevent pull-to-refresh hijack

---

## SpeakerSheet

**File**: `src\components\SpeakerSheet.tsx`

### Purpose
Bottom sheet showing speaker/session details: photo, name, tagline, time, stage, reminder, social pills, share.

### Features
- **Draggable**: Framer Motion drag with snap back
- **Close methods**: X button, backdrop tap, swipe-down, Android back-gesture
- **Social pills**: LinkedIn, Instagram, Website — conditionally rendered if URL exists. Open via `@capacitor/browser` (`Browser.open()`) so attendees return to app. Web fallback: `window.open()`
- **Reminder toggle**: Bell button. Light haptic.
- **Share session**: Native share sheet with pre-filled text
- **Post-talk resources**: `resource_links` array rendered as links
- **Back-gesture**: Registered with `BackStack` on mount when `item` exists
- `data-no-ptr` on container to prevent pull-to-refresh hijack
