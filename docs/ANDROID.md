# Android Configuration

## Project Structure

```
android/
├── app/
│   ├── build.gradle                  # Module-level Gradle config
│   ├── capacitor.build.gradle        # Capacitor plugin dependencies (auto-generated)
│   ├── proguard-rules.pro            # ProGuard rules
│   ├── src/main/
│   │   ├── AndroidManifest.xml       # App manifest + permissions
│   │   ├── java/com/tedx/companion/
│   │   │   └── MainActivity.java     # Entry activity (extends BridgeActivity)
│   │   ├── res/
│   │   │   ├── values/
│   │   │   │   ├── strings.xml       # App name, package name
│   │   │   │   ├── styles.xml        # App theme (dark, #000000 status bar)
│   │   │   │   └── colors.xml        # Color resources
│   │   │   ├── drawable/             # Splash screen, launcher background
│   │   │   ├── mipmap-*/             # Launcher icons (mdpi-xxxhdpi)
│   │   │   ├── xml/
│   │   │   │   ├── config.xml        # Capacitor config
│   │   │   │   └── file_paths.xml    # FileProvider paths
│   │   │   └── values-*              # Locale resources (auto-generated)
│   │   └── assets/public/            # Web app assets (copied by cap sync)
│   ├── assets/capacitor.config.json  # Synced Capacitor config
│   └── assets/capacitor.plugins.json # Registered Capacitor plugins
├── build.gradle                      # Top-level Gradle config
├── settings.gradle
├── variables.gradle                  # SDK versions (compileSdk 35, targetSdk 35, minSdk 22)
├── gradle.properties
├── local.properties                  # SDK path (local, not committed)
├── gradlew / gradlew.bat             # Gradle wrapper
└── capacitor-cordova-android-plugins/ # Cordova plugin bridge
```

## SDK Versions (`android/variables.gradle`)

| Setting | Value |
|---------|-------|
| `minSdkVersion` | 22 (Android 5.1) |
| `compileSdkVersion` | 35 (Android 15) |
| `targetSdkVersion` | 35 (Android 15) |

**Android 15/16 Edge-to-Edge**: `targetSdkVersion 35` enforces edge-to-edge rendering. The app uses:
- Dark native theme (`Theme.AppCompat.DayNight.NoActionBar`)
- `android:windowBackground=#000000`
- `android:statusBarColor=#000000`
- `android:windowLightStatusBar=false`
- `viewport-fit=cover` in `index.html`
- `env(safe-area-inset-*)` CSS variables

## AndroidManifest.xml

### Permissions Declared

| Permission | Purpose |
|------------|---------|
| `android.permission.INTERNET` | Network access |
| `android.permission.POST_NOTIFICATIONS` | Push notifications (Android 13+) |
| `android.permission.SCHEDULE_EXACT_ALARM` | Exact alarm scheduling for reminders |

### Key Settings

- `android:launchMode="singleTask"` — Single task instance
- `android:windowSoftInputMode="adjustResize"` — Resize on keyboard show
- `android:exported="true"` — Main activity exported for launcher

## Plugin Dependencies (`android/app/capacitor.build.gradle`)

All Capacitor plugins are included as Android library projects:
- `@capacitor/app`, `@capacitor/browser`, `@capacitor/haptics`, `@capacitor/keyboard`
- `@capacitor/local-notifications`, `@capacitor/push-notifications`
- `@capacitor/preferences`, `@capacitor/share`, `@capacitor/splash-screen`
- `@capacitor/status-bar`, `@capacitor-community/screen-brightness`
- `@capacitor-community/keep-awake`

## Build Commands

```bash
# 1. Build web assets
npm run build

# 2. Sync to Android
npx cap sync android

# 3. Build debug APK
cd android
./gradlew assembleDebug

# 4. Open in Android Studio
npx cap open android
```

## Known Android Issues

### 1. Push Notification Crash on Grant (CRITICAL)

**Symptom**: App crashes when user taps "Allow" on the notification permission dialog.

**Root Cause**: `PushNotifications.register()` calls `FirebaseMessaging.getInstance()`. Without `google-services.json` and `FirebaseApp.initializeApp()`, this throws `IllegalStateException: Default FirebaseApp is not initialized`, which Capacitor rethrows as an uncaught `RuntimeException`.

**Fix**: Keep `VITE_ENABLE_PUSH=false` (default) until Firebase is configured:
1. Create Firebase project, add Android app with package `com.tedx.companion`
2. Download `google-services.json` → place in `android/app/`
3. Set `VITE_ENABLE_PUSH=true` in `.env`
4. `npm run build && npx cap sync android`

### 2. Status Bar Color No-Op on Android 15/16

**Symptom**: `StatusBar.setBackgroundColor('#000000')` has no visual effect on Android 15+.

**Cause**: Edge-to-edge enforcement makes native `setStatusBarColor()` a no-op.

**Fix**: Dark native theme (`Theme.AppCompat.DayNight.NoActionBar`), `android:windowBackground=#000000`, `viewport-fit=cover`, and safe-area CSS variables handle this. The dark header blends with the status bar.

### 3. Back Gesture Behavior

**Symptom**: Once `backButton` listener is attached, Capacitor stops auto-`goBack()`.

**Fix**: `App.tsx` implements fallback: `BackStack.handle()` (overlays first) → `window.history.back()` → `CapacitorApp.exitApp()`.

## Play Store Requirements

### 12-Tester Closed Test Gate
Personal Google Play developer accounts created after November 13, 2023 must run a closed test with at least **12 opted-in testers for 14 continuous days** before applying for Production access.

### 16 KB Memory Page Alignment
Apps targeting Android 15+ (API 35) must support 16 KB memory page sizes. This app has **zero native `.so` libraries** (pure Java/Kotlin + WebView), so it complies automatically. Verify in Android Studio: Build → Analyze APK → check `lib/` folder Alignment column.

### google-services.json
Required for push notifications. If missing, push registration crashes on Android. Keep `VITE_ENABLE_PUSH=false` if not using push.

## App Signing

Debug builds use the default debug keystore. Release builds require a production keystore configured in `android/app/build.gradle` `signingConfigs`.
