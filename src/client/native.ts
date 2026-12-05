// Native (Electron desktop / Android Capacitor) builds: `npm run
// build:native` builds the client with VITE_NATIVE=1. Native builds skip
// the service worker and the update check: there is no web server to cache
// from, and updates come through the app store or a new build.

/** True in the desktop and Android apps (Vite env flag VITE_NATIVE=1). */
export const NATIVE = import.meta.env.VITE_NATIVE === '1';
