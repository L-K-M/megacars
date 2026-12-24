// `npm run build:native`: the Vite build for the Electron and Capacitor apps.
// Sets VITE_NATIVE=1 so the client knows it is a native build (no service
// worker, no update check), and leaves sourcemaps out to keep the apps lean.
// Build with a game server by setting VITE_SERVER_ORIGIN, e.g.
//   VITE_SERVER_ORIGIN=https://example.org npm run build:native
// which routes /api calls, the WebSocket and share links there
// (src/client/net/server.ts).

process.env.VITE_NATIVE = '1';

const { build } = await import('vite');

await build({ mode: 'production', build: { sourcemap: false } });

export {};
