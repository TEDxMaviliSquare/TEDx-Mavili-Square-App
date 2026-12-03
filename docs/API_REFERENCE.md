# API Reference

## Services (`src/services/`)

### NativeService (`src/services/native.ts`)

Wrapper around all `@capacitor/*` plugins. Single import point for native capabilities. All methods check `Capacitor.isNativePlatform()` first and wrap calls in `try/catch`.

| Method | Params | Returns | Platform | Description |
|--------|--------|---------|----------|-------------|
| `isNative()` | — | `boolean` | All | `Capacitor.isNativePlatform()` |
| `getPlatform()` | — | `string` | All | `'ios'`, `'android'`, or `'web'` |
| `initAppChrome()` | — | `Promise<void>` | Native | Sets `StatusBar.setStyle(Style.Dark)`, `StatusBar.setBackgroundColor('#000000')`, hides `SplashScreen` |
| `boostBrightnessForTicket()` | — | `Promise<void>` | Native | `ScreenBrightness.setBrightness(1.0)`, caches previous |
| `restoreBrightnessAfterTicket()` | — | `Promise<void>` | Native | Restores cached brightness |
| `hapticFeedback(style?)` | `'light'\|'medium'\|'heavy'` | `Promise<void>` | Native/web | `ImpactStyle.*` on native, `navigator.vibrate` on web |
| `hapticSuccess()` | — | `Promise<void>` | Native/web | `NotificationType.Success` on native, pattern vibrate on web |
| `onForeground(callback)` | `() => void` | `() => void` (unregister) | All | `appStateChange` on native, `visibilitychange` on web |
| `initPushNotifications(onToken, onNotification?)` | callbacks | `Promise<boolean>` | Native | Gated by `VITE_ENABLE_PUSH`. Registers FCM/APNs token. Returns `false` if push disabled or permission denied. |
| `storage.get<T>(key)` | `string` | `Promise<T \| null>` | All | `Preferences.get()` + `JSON.parse()`. Returns `null` on missing/error. Also writes to `localStorage` for sync reads. |
| `storage.set<T>(key, value)` | `string, T` | `Promise<void>` | All | `Preferences.set()` + `JSON.stringify()`. Also writes to `localStorage`. |
| `storage.remove(key)` | `string` | `Promise<void>` | All | `Preferences.remove()` |
| `getOrCreateVoterId()` | — | `Promise<string>` | All | Persisted UUID in `tedx_voter_device_uuid` |
| `shareContent(opts)` | `{title, text, url?}` | `Promise<'shared'\|'copied'\|'cancelled'>` | All | Native share, Web Share API, or clipboard fallback |

### Critical: Push Notification Crash Prevention

`PushNotifications.register()` on Android calls `FirebaseMessaging.getInstance()`. If `google-services.json` is missing or `FirebaseApp.initializeApp()` was never called, this throws a native `IllegalStateException` that Capacitor rethrows as an uncaught `RuntimeException` — JavaScript `try/catch` **cannot** prevent this process kill.

Fix: `initPushNotifications()` checks `VITE_ENABLE_PUSH === 'true'` before calling `register()`. Default is `false`. Keep it `false` until Firebase is configured.

---

## 2. ScheduleService (`src/services/schedule.ts`)

Manages the event schedule with Stale-While-Revalidate (SWR) and **version-counter delta sync**.

### Methods

| Method | Params | Returns | Description |
|--------|--------|---------|-------------|
| `getCachedData()` | — | `Promise<{items, control}>` | Returns cached data immediately, falls back to `FALLBACK_SCHEDULE` / `FALLBACK_LIVE_CONTROL` |
| `loadScheduleWithSWR(onFreshData?)` | callback | `Promise<{items, control}>` | Returns cached immediately, triggers background network refresh |
| `refreshFromNetwork()` | — | `Promise<{items, control} \| null>` | Fetches from Supabase (`schedule_items` + `live_control`). Returns `null` if unconfigured or error. Updates offline cache. Uses delta sync: fetches `live_control` first, compares `schedule_v` against cached version, only fetches full schedule table if version changed. Auto-creates `live_control` singleton row if missing. |
| `timeToMinutes(timeStr)` | `'HH:MM'` | `number` | Converts to minutes from midnight |
| `computeLiveStatus(items, delayMinutes?, referenceTime?)` | — | `LiveStatusSummary` | Computes happening-now sessions, progress percent, next session, delay indicator |

### Live Status Algorithm

```
Sort sessions by start_time
For each session:
  startMin = timeToMinutes(start_time) + delayMinutes
  endMin   = timeToMinutes(end_time) + delayMinutes

  If currentMinutes >= startMin AND currentMinutes < endMin:
    → Session is "Happening Now"
    → progressPercent = (elapsed / totalDuration) * 100

  Else if currentMinutes < startMin && nextSession not set:
    → Session is "Up Next"
```

### Delta Sync

`refreshFromNetwork()` reads `live_control` first (~150 bytes), compares `schedule_v` against the locally cached version, and only fetches the full `schedule_items` table if the version increased. This minimizes bandwidth on metered connections.

### Fallback Data

`FALLBACK_SCHEDULE` is loaded from `src/data/seed.json` and contains 11 pre-seeded sessions including:
- Dynamic "Happening Now" session (relative to current time ±15 min)
- Dynamic "Starting Soon" session (+5 min) for reminder edge-case testing
- Dynamic upcoming session (+35 min) for 10-minute reminder testing
- Parallel slots (2-way and 3-way at same times)
- Breaks, Main Stage, Workshops, Performances

### Data Fields Mapped from Supabase

`id`, `stage`, `start_time`, `end_time`, `type`, `title`, `speaker_name`, `speaker_tagline`, `bio`, `photo_url`, `resource_links`, `order_index`, `is_visible`, `topic_tag`, `linkedin_url`, `instagram_url`, `website_url`

---

## 3. TicketService (`src/services/tickets.ts`)

Manages ticket purchase (email OTP), wallet, and pre-sale/login/wallet view resolution.

### Methods

| Method | Params | Returns | Description |
|--------|--------|---------|-------------|
| `resolveTicketView(hasCachedPass, remoteTicketsMode?)` | `boolean, 'off_season'\|'live'\|'sold_out'?` | `TicketView` | `'wallet'` \| `'login'` \| `'presale'` |
| `getTicketsLive()` | — | `Promise<'off_season' \| 'live' \| 'sold_out' \| undefined>` | Remote `live_control.tickets_mode` with Preferences caching |
| `isDemoMode()` | — | `Promise<boolean>` | `app_config.demo_mode` check (defaults true) |
| `sendEmailOtp(email)` | `string` | `Promise<{success, error?}>` | Sends OTP via Supabase Auth or mock |
| `verifyEmailOtp(email, otp)` | `string, string` | `Promise<{success, tickets, error?}>` | Verifies OTP, fetches tickets |
| `fetchRemoteTickets(email)` | `string` | `Promise<Ticket[]>` | Queries `tickets` table by email |
| `getTicketByEmail(email)` | `string` | `Promise<Ticket[]>` | Custom RPC `get_ticket_by_email` — bypasses 2 emails/hour Auth limit |
| `getCachedTickets()` | — | `Promise<Ticket[] \| null>` | From Preferences cache |
| `getCachedEmail()` | — | `Promise<string \| null>` | From Preferences cache |
| `signOut()` | — | `Promise<void>` | Clears tickets, email, tickets-live cache |

### View Resolution Precedence

```
1. hasCachedPass (tickets.length > 0) → 'wallet'   [ALWAYS first — never lock out]
2. BUILD_TICKETS_LIVE === true → 'login'           [Build-time flag forces live]
3. remoteTicketsMode === 'live' → 'login'          [Remote Supabase override]
4. Otherwise → 'presale'
```

### Reviewer Bypass (Apple Store Review)

- Email: `reviewer@tedx-review.test` or `demo@tedx.test`
- OTP: `123456`
- **Security**: Requires BOTH email AND token. The old `|| token === '123456'` bug was fixed — any email with `123456` no longer unlocks tickets.
- `sendEmailOtp()` returns success immediately for reviewer emails (no real email sent).
- `handleOneTapReviewerAccess()` in TicketScreen auto-fills and submits.

### Demo Mode

`isDemoMode()` returns `true` unless production Supabase is configured AND `app_config.demo_mode = 'false'`. Defaults to `true` for App Store review safety.

---

## 4. PollService (`src/services/polls.ts`)

Manages live stage polling with zero WebSockets.

### Methods

| Method | Params | Returns | Description |
|--------|--------|---------|-------------|
| `hasVotedInPoll(pollId)` | `string` | `Promise<string \| null>` | Returns voted option_id or null |
| `getPollByRoomCode(code)` | `string` | `Promise<Poll \| null>` | Demo poll '4921' or Supabase query |
| `getActiveMainStagePoll()` | — | `Promise<Poll \| null>` | Open poll with `trigger_home_banner = true` |
| `submitVote(pollId, optionId)` | `string, string` | `Promise<{success, result?, error?}>` | Atomic vote via RPC |
| `getPollResultsSnapshot(pollId)` | `string` | `Promise<PollResultSummary \| null>` | Static results snapshot |

### Double-Vote Prevention

1. Local check: `tedx_voted_polls_map` (Preferences) — instant, no network
2. Server RPC: `cast_poll_vote` enforces `UNIQUE(poll_id, voter_id)` at database level
3. After vote: option_id stored in `tedx_voted_polls_map[pollId]`

### Voter ID

`NativeService.getOrCreateVoterId()` generates a device UUID stored in `tedx_voter_device_uuid`. Used as `p_voter_id` in the RPC.

### Demo Poll

Room code `4921` always available. `DEMO_SNAPSHOT` has 184 total votes across 4 options. Simulated votes increment the snapshot.

---

## 5. FeedService (`src/services/feed.ts`)

Manages BTS posts, partners, and FAQs with SWR.

### Methods

| Method | Params | Returns | Description |
|--------|--------|---------|-------------|
| `getBTSPosts(onFreshData?)` | callback | `Promise<BTSPost[]>` | Cached first, background Supabase refresh |
| `getPartners(onFreshData?)` | callback | `Promise<Partner[]>` | Cached first, background Supabase refresh |
| `getFAQs()` | — | `FAQItem[]` | Static FAQs (no network) |

### Fallback Data

- **BTS Posts**: 5 pre-seeded posts (1 pinned, various tags)
- **Partners**: 3 pre-seeded partners (Nova Labs Title, Vanguard Studio Platinum, Artisan Roast In-Kind)
- **FAQs**: 4 pre-seeded FAQs (tickets, venue, schedule, accessibility)

---

## 6. reminders.ts (Not a service object — exported functions)

Manages local talk reminders via `@capacitor/local-notifications`.

### Functions

| Function | Params | Returns | Description |
|----------|--------|---------|-------------|
| `getSavedSessionIds()` | — | `Promise<string[]>` | From Preferences + localStorage fallback |
| `toggleSessionReminder(session, delayMinutes?)` | `ScheduleItem, number?` | `Promise<{saved, status}>` | Add/remove reminder + local notification |
| `reconcileSessionReminders(sessions, delayMinutes)` | `ScheduleItem[], number` | `Promise<void>` | Re-schedule all saved reminders on schedule change |
| `registerNotificationTapListener(cb)` | `(sessionId) => void` | `() => void` (unregister) | Lock-screen notification tap → deep link |

### Notification Logic

- **Lead time**: 10 minutes before session start
- **Trigger time**: `start_time + delay_minutes - 10 minutes`
- **Too soon**: If session starts in <10 min, returns `'too_soon'` but still saves to lineup
- **Denied**: If notification permission denied, returns `'denied'`
- **ID generation**: Hash of session ID to 32-bit integer (`toNotificationId`)

---

## 7. notifications.ts (PushService)

Manages push notification registration and foreground banners.

### Methods

| Method | Params | Returns | Description |
|--------|--------|---------|-------------|
| `onForegroundNotification(cb)` | `(payload) => void` | `() => void` (unregister) | Subscribe to foreground push banners |
| `registerDevice()` | — | `Promise<void>` | Register FCM/APNs token, upsert to `device_tokens` |

### Push Flow

```
requestPermissions() → checkPermissions() → register()
    │                                               │
    ▼                                               ▼
registration listener → onToken(token)              registrationError listener
    │                                               │
    ▼                                               ▼
Cache token → Upsert to device_tokens (Supabase)   Log error
    │
    ▼
pushNotificationReceived listener → notify UI listeners
```

### Important: Push is Gated

`NativeService.initPushNotifications()` checks `VITE_ENABLE_PUSH === 'true'` before calling `register()`. If `false`, returns `false` immediately without touching Firebase. This prevents the Android native crash on unconfigured Firebase.

---

## 8. backStack.ts

LIFO registry for Android back-gesture overlay management.

### Methods

| Method | Params | Returns | Description |
|--------|--------|---------|-------------|
| `register(handler)` | `() => boolean` | `() => void` (unregister) | Register a back handler; returns unregister function |
| `handle()` | — | `boolean` | Invokes handlers top-down (LIFO). Returns `true` if consumed. |
| `size()` | — | `number` | Diagnostic: count of registered handlers |

### Registration Pattern

```tsx
useEffect(() => {
  if (!item) return;
  const unregister = BackStack.register(() => {
    NativeService.hapticFeedback('light');
    onClose();
    return true; // consumed
  });
  return unregister;
}, [item, onClose]);
```

### Components Using BackStack

- `SpeakerSheet` — closes sheet on back
- `ImageModal` — closes lightbox on back

### App.tsx Fallback

When no overlay consumes the back event:
1. `window.history.back()` if `canGoBack` (react-router popstate)
2. `CapacitorApp.exitApp()` if at root

---

## 9. ModService (`src/services/mod.ts`)

Organizer moderation service. Passcode protected.

### Methods

| Method | Params | Returns | Description |
|--------|--------|---------|-------------|
| `verifyPasscode(pin)` | `string` | `Promise<{success, error?}>` | Demo passcodes offline / `mod-api` edge function in production |
| `getAdminPolls()` | — | `Promise<AdminPollItem[]>` | All polls for organizer panel |
| `createPoll(question, options, triggerBanner?)` | — | `Promise<{success, poll?, error?}>` | Create poll with 4-digit room code |
| `updatePollStatus(pollId, status, triggerBanner?)` | — | `Promise<{success, error?}>` | Change draft/open/closed + home banner |
| `deletePoll(pollId)` | — | `Promise<{success, error?}>` | Delete poll |
| `resetPollVotes(pollId)` | — | `Promise<{success, error?}>` | Reset vote counts |
| `getLiveControl()` | — | `Promise<{delay_minutes, live_banner_message}>` | Get stage delay + banner |
| `updateLiveControl(delayMinutes, bannerMessage?)` | — | `Promise<{success, error?}>` | Update stage delay + banner |
| `sendPushBroadcast(title, body)` | `string, string` | `Promise<{success, delivered?, error?}>` | Send push via `send-push-broadcast` edge function |
| `getPushHistory()` | — | `Promise<PushBroadcastHistoryItem[]>` | Get broadcast history |
| `getPollByRoomCode(code)` | `string` | `Promise<AdminPollItem \| null>` | Find poll by room code |
| `simulateVote(pollId, optionId?)` | `string, string?` | `Promise<{success, total_votes?, counts?}>` | Demo vote simulation |
| `parseEventoraCSV(csvContent)` | `string` | `CSVParseResult` | Parse Eventora CSV export |
| `bulkUpsertTickets(tickets, onProgress?)` | `array, callback` | `Promise<{success, insertedCount, error?}>` | Bulk insert tickets (batches of 100) |

### Offline Mode

When no production Supabase:
- `mockPollsData`: 2 polls (room codes 4921, 8802)
- `mockLiveControl`: `{delay_minutes: 0, live_banner_message: null}`
- `mockPushHistory`: 1 entry ("Welcome to TEDx 2026")
- `bulkUpsertTickets` simulates processing with 60ms delays per 20 tickets
- `verifyPasscode` accepts `tedx2026` or `admin`

---

## 10. Hooks (`src/hooks/`)

### usePullToRefresh

Zero-clutter pull-to-refresh hook. Only activates on downward drag when the scroll container is at `scrollTop === 0`.

| Property | Type | Description |
|----------|------|-------------|
| `scrollRef` | `RefObject<HTMLDivElement>` | Attach to scroll container |
| `pullY` | `number` | Current slot height in px (0 to 44) |
| `status` | `'idle' \| 'pulling' \| 'ready' \| 'syncing' \| 'done'` | Pull state |
| `feedback` | `string` | Transient confirmation line ('Updated just now' / 'Offline • Saved schedule') |
| `handlers` | `PullToRefreshHandlers` | Touch event handlers (`onTouchStart`, `onTouchMove`, `onTouchEnd`, `onTouchCancel`) |

### useDelayedLoading

Never flashes skeleton UI on fast network responses. Wraps async loading states so skeletons render only if a request exceeds the threshold (default 180ms).

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `isLoading` | `boolean` | — | Whether data is currently loading |
| `thresholdMs` | `number` | `180` | Milliseconds to wait before showing loading state |

| Return | Type | Description |
|--------|------|-------------|
| `showLoading` | `boolean` | `true` only if loading has persisted for `thresholdMs` |

### useIdlePreload

After initial mount, schedules a task via `requestIdleCallback` to pre-warm the browser cache for key images.

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `imageUrls` | `string[]` | `[]` | Array of image URLs to pre-warm |
