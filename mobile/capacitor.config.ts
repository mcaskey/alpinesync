import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.alpinesync.app',
  appName: 'AlpineSync',
  webDir: '../client/dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0B1220',
    },
  },
};

export default config;
