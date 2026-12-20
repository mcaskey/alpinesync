/// <reference types="@capacitor/status-bar" />
/// <reference types="@capacitor/splash-screen" />

import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.alpinesync.app',
  appName: 'AlpineSync',
  webDir: '../client/dist',
  backgroundColor: '#F4F5F7',
  loggingBehavior: 'none',
  zoomEnabled: false,
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'never',
    scrollEnabled: false,
    allowsLinkPreview: false,
    preferredContentMode: 'mobile',
    backgroundColor: '#F4F5F7',
  },
  android: {
    backgroundColor: '#F4F5F7',
    webContentsDebuggingEnabled: false,
    adjustMarginsForEdgeToEdge: 'disable',
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'LIGHT',
    },
    SplashScreen: {
      launchAutoHide: false,
      launchShowDuration: 2200,
      launchFadeOutDuration: 220,
      backgroundColor: '#F4F5F7',
      showSpinner: false,
    },
  },
};

export default config;
