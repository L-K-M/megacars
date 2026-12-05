import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The Android app wraps the native Vite build (dist/, `npm run
 * android:sync`). `npm run build:native` can set VITE_SERVER_ORIGIN to
 * point the game at a server; without it the app is fully offline.
 */
const config: CapacitorConfig = {
  appId: 'ch.lkmc.megacars',
  appName: 'Megacars',
  webDir: 'dist',
  backgroundColor: '#000000',
};

export default config;
