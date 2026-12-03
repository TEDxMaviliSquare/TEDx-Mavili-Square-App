import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { ScreenBrightness } from '@capacitor-community/screen-brightness';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { PushNotifications } from '@capacitor/push-notifications';
import { Share } from '@capacitor/share';
import { App as CapacitorApp } from '@capacitor/app';
import { ENABLE_PUSH } from '@/config/env';

// Cached previous brightness to restore on leaving ticket screen
let originalBrightness: number | null = null;

export const NativeService = {
  /**
   * Check if running on iOS or Android native runtime
   */
  isNative: (): boolean => {
    return Capacitor.isNativePlatform();
  },

  /**
   * Platform name ('ios', 'android', or 'web')
   */
  getPlatform: (): string => {
    return Capacitor.getPlatform();
  },

  /**
   * Initialize Auditorium Dark Status Bar and dismiss Splash Screen
   */
  initAppChrome: async (): Promise<void> => {
    if (!Capacitor.isNativePlatform()) return;

    try {
      // Configure edge-to-edge dark auditorium status bar.
      // Style.Dark = light status-bar icons on a dark background.
      // On Android 15/16 enforced edge-to-edge, native setStatusBarColor is a no-op;
      // rely on viewport-fit=cover + env(safe-area-inset-*) + dark native theme,
      // and set #000000 so no light bar can paint over the dark header.
      await StatusBar.setStyle({ style: Style.Dark });
      // Request #000000 on every native platform; unsupported targets reject and are caught.
      // (Android applies it; on Android 15/16 edge-to-edge it's a no-op, dark theme covers it;
      // iOS `setBackgroundColor` is effectively a no-op / rejects safely.)
      await StatusBar.setBackgroundColor({ color: '#000000' });
    } catch (e) {
      console.warn('[NativeService] StatusBar init skipped or failed:', e);
    }

    try {
      // Hide native splash screen once DOM is mounted
      await SplashScreen.hide({ fadeOutDuration: 300 });
    } catch (e) {
      console.warn('[NativeService] SplashScreen.hide skipped:', e);
    }
  },

  /**
   * Screen Brightness: Boost to 100% when displaying Eventora QR code.
   * Stores previous brightness so it can be restored on exit.
   */
  boostBrightnessForTicket: async (): Promise<void> => {
    if (!Capacitor.isNativePlatform()) return;

    try {
      const current = await ScreenBrightness.getBrightness();
      originalBrightness = current.brightness;
      await ScreenBrightness.setBrightness({ brightness: 1.0 });
    } catch (e) {
      console.warn('[NativeService] ScreenBrightness boost error:', e);
    }
  },

  /**
   * Screen Brightness: Restore previous user brightness level on exit.
   */
  restoreBrightnessAfterTicket: async (): Promise<void> => {
    if (!Capacitor.isNativePlatform() || originalBrightness === null) return;

    try {
      await ScreenBrightness.setBrightness({ brightness: originalBrightness });
      originalBrightness = null;
    } catch (e) {
      console.warn('[NativeService] ScreenBrightness restore error:', e);
    }
  },

  /**
   * Haptics: Light tactile click for tab navigation and buttons
   */
  hapticFeedback: async (style: 'light' | 'medium' | 'heavy' = 'light'): Promise<void> => {
    if (Capacitor.isNativePlatform()) {
      try {
        const impactStyle =
          style === 'heavy'
            ? ImpactStyle.Heavy
            : style === 'medium'
            ? ImpactStyle.Medium
            : ImpactStyle.Light;
        await Haptics.impact({ style: impactStyle });
      } catch (e) {
        console.debug('[NativeService] Haptics impact error:', e);
      }
    } else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(style === 'heavy' ? 25 : style === 'medium' ? 15 : 8);
      } catch {
        // web vibration blocked or unsupported
      }
    }
  },

  /**
   * Haptics: Success feedback for poll vote submission or ticket verified
   */
  hapticSuccess: async (): Promise<void> => {
    if (Capacitor.isNativePlatform()) {
      try {
        await Haptics.notification({ type: NotificationType.Success });
      } catch (e) {
        console.debug('[NativeService] Haptics notification error:', e);
      }
    } else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([10, 50, 15]);
      } catch {
        // web vibration blocked
      }
    }
  },

  /**
   * App Lifecycle: Register callback when returning to foreground
   * Returns a cleanup / unregister function.
   */
  onForeground: (callback: () => void): (() => void) => {
    if (Capacitor.isNativePlatform()) {
      let handlePromise = CapacitorApp.addListener('appStateChange', (state) => {
        if (state.isActive) {
          callback();
        }
      });

      return () => {
        handlePromise.then((handle) => handle.remove()).catch(() => {});
      };
    } else {
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          callback();
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      };
    }
  },

  /**
   * Push Notifications: Register device token and listeners
   */
  initPushNotifications: async (
    onToken: (token: string) => void,
    onNotification?: (notification: unknown) => void
  ): Promise<boolean> => {
    if (!Capacitor.isNativePlatform()) {
      console.info('[NativeService] Push notifications skipped (Web environment)');
      return false;
    }

    // Feature flag: never touch native Firebase registration unless push is fully wired up.
    // `PushNotifications.register()` on Android throws an unhandled native
    // `IllegalStateException: Default FirebaseApp is not initialized` that kills the
    // process; a JS try/catch CANNOT prevent that native crash. Only call `register()`
    // when `VITE_ENABLE_PUSH=true` AND Firebase (`google-services.json` /
    // `FirebaseApp.initializeApp`) is configured. `@capacitor/local-notifications`
    // (session reminders) does NOT need this and works regardless.
    if (!ENABLE_PUSH) {
      console.info('[NativeService] Push disabled (VITE_ENABLE_PUSH not true); skipping native registration. Local notifications unaffected.');
      return false;
    }

    try {
      let permStatus = await PushNotifications.checkPermissions();
      if (permStatus.receive === 'prompt') {
        permStatus = await PushNotifications.requestPermissions();
      }

      if (permStatus.receive !== 'granted') {
        console.warn('[NativeService] Push notifications permission denied');
        return false;
      }

      await PushNotifications.addListener('registration', (token) => {
        onToken(token.value);
      });

      await PushNotifications.addListener('registrationError', (err) => {
        console.error('[NativeService] Push registration error:', err);
      });

      if (onNotification) {
        await PushNotifications.addListener('pushNotificationReceived', (notification) => {
          onNotification(notification);
        });
      }

      await PushNotifications.register();
      return true;
    } catch (e) {
      console.warn('[NativeService] PushNotifications initialization failed:', e);
      return false;
    }
  },

  /**
   * Offline Storage: Typed helpers backed by @capacitor/preferences
   */
  storage: {
    get: async <T>(key: string): Promise<T | null> => {
      try {
        const { value } = await Preferences.get({ key });
        if (!value) return null;
        return JSON.parse(value) as T;
      } catch (e) {
        console.warn(`[NativeService] Error reading storage key "${key}":`, e);
        return null;
      }
    },

    set: async <T>(key: string, value: T): Promise<void> => {
      try {
        await Preferences.set({
          key,
          value: JSON.stringify(value),
        });
        // Also write to localStorage directly for synchronous reads on web
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(key, JSON.stringify(value));
        }
      } catch (e) {
        console.warn(`[NativeService] Error writing storage key "${key}":`, e);
      }
    },

    remove: async (key: string): Promise<void> => {
      try {
        await Preferences.remove({ key });
      } catch (e) {
        console.warn(`[NativeService] Error removing storage key "${key}":`, e);
      }
    },
  },

  /**
   * Voter Device ID: Persisted unique UUID for anti-spam voting on free-tier
   */
  getOrCreateVoterId: async (): Promise<string> => {
    const STORAGE_KEY = 'tedx_voter_device_uuid';
    const existing = await NativeService.storage.get<string>(STORAGE_KEY);
    if (existing) return existing;

    const newUuid =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : 'voter_' + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);

    await NativeService.storage.set(STORAGE_KEY, newUuid);
    return newUuid;
  },

  /**
   * Native OS Share Sheet via @capacitor/share with Web Share & Clipboard fallbacks
   */
  shareContent: async (opts: {
    title: string;
    text: string;
    url?: string;
  }): Promise<'shared' | 'copied' | 'cancelled'> => {
    if (Capacitor.isNativePlatform()) {
      try {
        await Share.share({
          title: opts.title,
          text: opts.text,
          url: opts.url,
          dialogTitle: opts.title,
        });
        return 'shared';
      } catch {
        return 'cancelled';
      }
    }

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: opts.title,
          text: opts.text,
          url: opts.url,
        });
        return 'shared';
      } catch {
        return 'cancelled';
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        const clipboardText = opts.url ? `${opts.text}\n${opts.url}` : opts.text;
        await navigator.clipboard.writeText(clipboardText);
        return 'copied';
      } catch {
        return 'cancelled';
      }
    }

    return 'cancelled';
  },
};

