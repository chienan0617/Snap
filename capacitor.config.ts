import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.castudio.snap',
  appName: 'CA Studio',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    path: 'mvp/android',
    backgroundColor: '#0B0C10',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 550,
      launchAutoHide: true,
      launchFadeOutDuration: 220,
      backgroundColor: '#0B0C10',
      androidScaleType: 'CENTER_INSIDE',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0B0C10',
      overlaysWebView: false,
    },
  },
};

export default config;
