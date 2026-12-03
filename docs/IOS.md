# iOS Configuration

## Prerequisites

- **macOS** with Xcode installed (iOS cannot be built on Windows or Linux)
- Apple Developer account (for device testing and App Store distribution)
- `@capacitor/ios@^6.2.0` (already in devDependencies)

## Adding iOS

```bash
# 1. Build web assets
npm run build

# 2. Add iOS platform (first time only)
npx cap add ios

# 3. Sync assets and install CocoaPods
npx cap sync ios

# 4. Open in Xcode
npx cap open ios
```

## iOS-Specific Considerations

### Status Bar

- `StatusBar.setStyle(Style.Dark)` works on iOS (sets `statusBarStyle = .lightContent`)
- `StatusBar.setBackgroundColor('#000000')` is a **no-op on iOS** — the plugin calls `call.unimplemented()`
- **Info.plist requirement**: `UIViewControllerBasedStatusBarAppearance = YES` must be set
- iOS uses the dark native theme, so the status bar blends with the dark header naturally

### Push Notifications (APNs, NOT Firebase)

iOS uses Apple Push Notification service (APNs), not Firebase Cloud Messaging.

**Requirements for iOS push**:
1. Apple Developer account with Push Notifications capability enabled
2. APNs authentication key (`.p8`) uploaded to Apple Developer → Keys
3. Push Notifications capability toggled ON in Xcode (Signing & Capabilities tab)
4. `VITE_ENABLE_PUSH=true` and Firebase configured (for the client-side gate)

**Current limitation**: The `send-push-broadcast` edge function uses FCM only (Android). iOS users will **not** receive remote push until an APNs provider path is implemented.

### Local Notifications

`@capacitor/local-notifications` works on iOS via `UNUserNotificationCenter`. No Firebase needed. 10-minute talk reminders work on iOS if the user grants notification permission.

### Info.plist Keys Required

| Key | Value | Purpose |
|-----|-------|---------|
| `UIViewControllerBasedStatusBarAppearance` | `YES` | Required by status-bar plugin |
| `UIBackgroundModes` | `remote-notification` | Background push delivery |
| `NSUserNotificationUsageDescription` | String | Local notification permission description |

### Safe Areas

iOS uses `env(safe-area-inset-*)` CSS variables. The app already defines:
- `--sat`, `--sab`, `--sal`, `--sar` via `env(safe-area-inset-*)`
- `pt-safe`, `pb-safe` utility classes
- Bottom dock uses `mb-[env(safe-area-inset-bottom,0px)]` and `bottom-dock` class with safe-area padding

### Keyboard

`@capacitor/keyboard` with `resize: 'native'` and `resizeOnFullScreen: true`:
- iOS: Resizes the whole WebView when keyboard appears
- Android: `resizeOnFullScreen` workaround for fullscreen WebView
- `windowSoftInputMode="adjustResize"` in AndroidManifest.xml

### Keep Awake

`@capacitor-community/keep-awake@5.0.1` works on iOS via `UIApplication.shared.isIdleTimerDisabled = true`. Used on the TicketScreen while QR pass is visible.

### Screen Brightness

`@capacitor-community/screen-brightness` works on iOS via `UIScreen.main.brightness`. Boosts to 100% for QR code scanning.

### Build Settings

- iOS deployment target: 14.0 (set in `ios/App/Podfile`)
- Swift version: 5.9+ (Capacitor 6 requirement)
- If CocoaPods reports Swift version conflicts, add to `ios/App/Podfile`:
  ```ruby
  post_install do |installer|
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        config.build_settings['SWIFT_VERSION'] = '5.9'
      end
    end
  end
  ```

### iOS App Icons

`apple-devices/` directory contains App Icon assets for iOS, macOS, watchOS. These need to be added to `ios/App/App/AppIcon.appiconset` during Xcode configuration.

### Deep Links

Not currently configured for iOS. To enable custom URL schemes:
1. Add `server.iosScheme` to `capacitor.config.ts`
2. Add `CFBundleURLTypes` to `Info.plist`
3. Handle `appUrlOpen` event from `@capacitor/app`
