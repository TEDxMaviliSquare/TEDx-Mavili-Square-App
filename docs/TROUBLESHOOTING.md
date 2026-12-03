# Troubleshooting

## Crash on Notification Grant (Android)

**Symptom**: App crashes immediately when user taps "Allow" on the notification permission dialog.

**Cause**: `PushNotifications.register()` calls `FirebaseMessaging.getInstance()`. Without `google-services.json` and `FirebaseApp.initializeApp()`, this throws a native `IllegalStateException` that Capacitor rethrows as an uncaught `RuntimeException`. JavaScript `try/catch` cannot prevent this process kill.

**Fix**:
1. Keep `VITE_ENABLE_PUSH=false` (default) — push registration is gated and skipped
2. If push is needed: Add `android/app/google-services.json` (package `com.tedx.companion`), set `VITE_ENABLE_PUSH=true`, rebuild, `npx cap sync android`

**Verification**: `adb logcat` — look for `IllegalStateException: Default FirebaseApp is not initialized` when tapping "Allow".

## Status Bar Shows Light on Android 15/16

**Symptom**: Status bar icons or background appear light instead of dark.

**Cause**: Android 15+ edge-to-edge enforcement makes `setStatusBarColor()` a no-op.

**Fix**: Already handled in code:
- Native theme: `Theme.AppCompat.DayNight.NoActionBar` with `android:windowBackground=#000000`
- `android:windowLightStatusBar=false`
- `viewport-fit=cover` in `index.html`
- Safe-area CSS variables in `index.css`

## Pull-to-Refresh Not Activating

**Symptom**: Pulling down on schedule doesn't trigger refresh.

**Causes and fixes**:
1. **Scroll container not at top**: Pull-to-refresh only activates when `scrollTop === 0`. Scroll to top first.
2. **Drag started inside overlay**: Elements with `data-no-ptr` (SpeakerSheet, ImageModal, toasts) block pull-to-refresh.
3. **Missing `overscroll-behavior-y: none`**: Already applied to `html, body, main` in `index.css`.
4. **Stale Android build**: Re-run `npm run build && npx cap sync android`.

## Presale Not Turning Off (`VITE_TICKETS_LIVE=true` Ignored)

**Symptom**: `VITE_TICKETS_LIVE=true` but app still shows presale.

**Causes**:
1. **Remote `tickets_mode=false` beats build flag**: Old code used `remote ?? build`. Fixed to `BUILD_TICKETS_LIVE || remote === true`. Rebuild with `VITE_TICKETS_LIVE=true`.
2. **Stale cached `false`**: `tedx_tickets_live_remote` in Preferences caches `false`. Cleared on `signOut()` or app data clear.
3. **Env not baked**: `VITE_TICKETS_LIVE` must be set at `vite build` time, not at runtime. `cap sync` does not re-read `.env`.
4. **Android bundle stale**: Re-run `npm run build && npx cap sync android`.

**Fix**:
```bash
$env:VITE_TICKETS_LIVE='true'   # PowerShell
npm run build
npx cap sync android
# Clear app data on device or sign out
```

## Mod Screen Passcode Not Working

**Symptom**: Passcode `tedx2026` or `admin` rejected in production mode.

**Cause**: Production mode calls `mod-api` edge function, which compares against `MOD_CONSOLE_PASSCODE` env var. If not set, edge function returns 401.

**Fix**:
1. Offline/demo (no Supabase): passcodes `tedx2026`/`admin` work
2. Production: Set `MOD_CONSOLE_PASSCODE` in Supabase Edge Functions → `mod-api` → Environment Variables. Redeploy mod-api.

## iOS Push Notifications Not Working

**Symptom**: iOS users don't receive push notifications.

**Cause**: `send-push-broadcast` uses FCM (Android only). iOS uses APNs, which is not wired.

**Fix**: iOS remote push requires:
1. Apple Developer Push Notifications capability
2. APNs `.p8` auth key
3. A separate APNs provider implementation (not currently wired)

Local notifications (10-min reminders) work on iOS via `@capacitor/local-notifications`.

## Build Fails on iOS (CocoaPods)

**Symptom**: `pod install` fails in `ios/`.

**Cause**: Swift version mismatch between Capacitor 6 and community plugins.

**Fix**: Add to `ios/App/Podfile`:
```ruby
post_install do |installer|
  installer.pods_project.targets.each do |target|
    target.build_configurations.each do |config|
      config.build_settings['SWIFT_VERSION'] = '5.9'
    end
  end
end
```

## Voter ID / Double Vote Prevention

**Symptom**: User can vote twice in a poll.

**Defense layers**:
1. Local: `tedx_voted_polls_map` in Preferences — checked before network
2. Server: `UNIQUE(poll_id, voter_id)` constraint on `poll_votes` table
3. RPC: `cast_poll_vote` enforces uniqueness

If local cache is cleared, user could vote again until server rejects. This is acceptable for free-tier Supabase.

## Offline / Airplane Mode

The app works offline after first load. Data sources:
- Schedule: `tedx_cached_schedule` (Preferences)
- Tickets: `tedx_cached_tickets` (Preferences)
- BTS Feed: `tedx_cached_bts_posts` (Preferences)
- Partners: `tedx_cached_partners` (Preferences)
- Tickets-live: `tedx_tickets_live_remote` (Preferences)
- Voter ID: `tedx_voter_device_uuid` (Preferences)

Network errors are silently swallowed — cached data continues to display.

## Brightness Not Restoring After Ticket Screen

**Symptom**: Screen brightness stays at 100% after leaving TicketScreen.

**Cause**: `restoreBrightnessAfterTicket()` called in `useEffect` cleanup when `tickets.length` changes to 0. If the component unmounts unexpectedly, cleanup may not run.

**Fix**: The effect cleanup handles this. If brightness is stuck, restart the app or navigate away and back to the ticket screen.

## Supabase RLS Blocks Queries

**Symptom**: Schedule/polls/tickets return empty in production.

**Cause**: Row Level Security policies may block anonymous reads.

**Fix**: Check Supabase Dashboard → Table Editor → RLS policies. Ensure `Public read` policies exist for `schedule_items`, `bts_posts`, `live_control`, `polls`, `partners` with `USING (true)` or appropriate visibility checks.

## `.env` Not Found

**Symptom**: `VITE_*` variables are undefined, app uses demo fallbacks.

**Cause**: No `.env` file exists. Only `.env.example` is present.

**Fix**:
```bash
cp .env.example .env
# Edit .env with actual values
```
Then `npm run build` and `npx cap sync android`.

## `.env` Committed to Git

**Symptom**: Secrets accidentally committed to version control.

**Cause**: No `.gitignore` file existed.

**Fix**: `.gitignore` now exists with:
```
.env
.env.local
.env.*.local
node_modules/
dist/
ios/
android/.gradle/
android/app/build/
*.log
.DS_Store
.idea/
.vscode/
```

**Verify**: `git status` should not show `.env` as untracked or modified.

## optimize-media Edge Function Fails

**Symptom**: Images not converted to WebP, original URLs used instead.

**Causes**:
1. `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` not set in edge function env
2. `event-media` storage bucket not created
3. `CMS_SYNC_SECRET` mismatch between Google Sheets and Supabase

**Fix**:
1. Set env vars in Supabase Dashboard → Edge Functions → `optimize-media`
2. Create storage bucket: `supabase storage bucket create event-media --public`
3. Ensure `CMS_SYNC_SECRET` matches between Google Sheets and Supabase

## GDPR Wipe Not Running

**Symptom**: Old tickets/poll_votes not deleted after 7/14 days.

**Cause**: `pg_cron` extension not enabled or cron jobs not scheduled.

**Fix**:
1. Enable extension: `CREATE EXTENSION IF NOT EXISTS pg_cron;`
2. Run the migration `20261201000003_gdpr_wipe_pg_cron.sql`
3. Verify jobs: `SELECT * FROM cron.job;`
