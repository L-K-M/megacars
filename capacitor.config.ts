import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The Android and iOS apps wrap the native Vite build in dist/.
 * Set VITE_SERVER_ORIGIN to point either app at a game server. Both
 * run offline by default.
 */
const config: CapacitorConfig = {
  appId: 'ch.lkmc.megacars',
  appName: 'Megacars',
  webDir: 'dist',
  backgroundColor: '#000000',
  ios: { contentInset: 'never', scrollEnabled: false, allowsLinkPreview: false },
};

export default config;
