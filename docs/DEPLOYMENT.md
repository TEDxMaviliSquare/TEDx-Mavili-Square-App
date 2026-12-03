# Deployment Guide

## Build Pipeline

```
1. npm run build          # tsc -b && vite build (bakes VITE_* env into dist/)
2. npx cap sync android   # Copy dist/ → android/app/src/main/assets/public/
3. ./gradlew assembleDebug # Build Android APK (or Release)
4. Install APK on device
```

For iOS (macOS only):
```
1. npm run build
2. npx cap sync ios       # Copy dist/ + pod install
3. Open in Xcode → Archive → Upload to App Store
```

## Environment Variables at Build Time

`VITE_*` variables are read **only at `vite build` time**. They are statically replaced in the JavaScript bundle. `cap sync` does **not** read `.env` or re-run `vite build`.

**Correct workflow for changing `VITE_TICKETS_LIVE`**:
```bash
# 1. Edit .env (or set shell variable)
$env:VITE_TICKETS_LIVE='true'   # PowerShell
export VITE_TICKETS_LIVE=true   # bash/zsh

# 2. Rebuild web assets
npm run build

# 3. Sync to native projects
npx cap sync android
npx cap sync ios

# 4. Rebuild native
cd android && ./gradlew assembleRelease
# OR open in Xcode and Archive for iOS
```

## Android Release Build

```bash
cd android
./gradlew assembleRelease
```

Requires release signing configuration in `android/app/build.gradle`:
```gradle
signingConfigs {
    release {
        storeFile file("my-release-key.keystore")
        storePassword "your-password"
        keyAlias "your-alias"
        keyPassword "your-password"
    }
}
buildTypes {
    release {
        signingConfig signingConfigs.release
        minifyEnabled true
        proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
    }
}
```

## iOS Release Build (macOS only)

1. `npx cap open ios`
2. In Xcode: Select generic iOS device
3. Product → Archive
4. Upload to App Store Connect
5. Submit for review

### App Store Review Notes

Include these in App Store Connect → App Information → Review Information:

- **Demo account**: `reviewer@tedx-review.test` / OTP `123456`
- **Moderator passcode**: `tedx2026` or `admin` (offline mode)
- **Features**: Offline-first, local notifications, QR ticket wallet, stage polling, organizer panel
- **No WebSockets**: All communication is stateless HTTP via Supabase RPC
- **Push notifications**: Not configured for iOS (FCM/Android only)

## Play Store Release

### 12-Tester Closed Test Gate
Personal accounts created after Nov 13, 2023 need **12 opted-in testers for 14 continuous days** before Production access.

### Release Checklist

- [ ] `google-services.json` in `android/app/` (if push enabled)
- [ ] `VITE_ENABLE_PUSH=true` if push required
- [ ] Release keystore configured
- [ ] `minSdkVersion 22`, `targetSdkVersion 35`
- [ ] No native `.so` libraries (16 KB page alignment compliant)
- [ ] App icons at all densities (mdpi through xxxhdpi)
- [ ] Play Store listing: screenshots, description, privacy policy

## CMS Content Updates (No App Update Required)

The schedule, BTS feed, and live control are synced from Google Sheets via the `sync-cms` edge function. To update content without rebuilding:

1. Edit the Google Sheets ('Schedule', 'BTS_Feed', 'Live_Control' tabs)
2. Run "TEDx App → Publish to Live App" from the Apps Script menu
3. The `sync-cms` edge function upserts to Supabase
4. The app picks up changes on next `refreshFromNetwork()` (app foreground or pull-to-refresh)

### Google Sheets Column Mapping

**Schedule tab** (columns A–O):
- A: id, B: stage, C: start_time, D: end_time, E: type, F: title, G: speaker_name, H: speaker_tagline, I: bio, J: photo_url, K: is_visible, L: order_index, M: topic_tag, N: linkedin_url, O: instagram_url, P: website_url

**Live_Control tab** (row 2):
- A: delay_minutes, B: live_banner_message, C: tickets_mode

### Database Seed (Required Before First Use)

Apply the seed schema before running the app against production Supabase:

```bash
# Link to your project
supabase link --project-ref <your-project-ref>

# Push all migrations
supabase db push

# Or apply seed.sql manually in Supabase SQL Editor
```

The seed creates the `live_control` singleton row (`id=1`, `tickets_mode=false`, `active_poll_code='4921'`) and the `app_config` row (`demo_mode='true'`). Without these, `refreshFromNetwork()` may error on `.single()` queries against `live_control`, and demo features will not behave as expected.

## Offline-First Behavior

The app is designed to work completely offline after first load:

| Feature | Offline Behavior |
|---------|-----------------|
| Schedule | Shows cached schedule + fallback data |
| Tickets | Shows cached QR wallet |
| BTS Feed | Shows cached posts |
| Partners | Shows cached partners |
| FAQs | Static (always available) |
| Polls | Shows demo poll; voting simulated locally |
| Reminders | Local notifications (device-only) |
| Mod Screen | Mock data (demo mode) |

Network is only required for: initial push token registration, remote ticket verification, live control updates, and CMS sync.
