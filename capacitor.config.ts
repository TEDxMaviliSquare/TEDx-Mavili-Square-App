import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tedx.companion',
  appName: 'TEDx Mavili Square',
  webDir: 'dist',
  server: {
    cleartext: false,
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: false, // Manual hide after hydration completes
      backgroundColor: '#08080A',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#000000',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    Keyboard: {
      // Android 15/16 edge-to-edge + keyboard: resize WebView so inputs aren't hidden.
      resizeOnFullScreen: true,
      resize: 'native',
    },
  },
};

export default config;
