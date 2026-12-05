// Electron main process for the Megacars desktop app.
//
// The Vite build in dist/ is served from a privileged custom scheme
// (app://megacars/), registered before the app is ready with the same
// rights as https: standard, secure, fetch, streams and CORS. That is what
// makes ES modules, module workers, the AudioWorklet in /audio, the
// WebAssembly build of libopenmpt in /vendor and fetch('/music/...') work
// from a local directory with no web server. The page runs fully sandboxed
// (contextIsolation on, nodeIntegration off, sandbox on) and loads no remote
// content; only a VITE_SERVER_ORIGIN the client bundle was built with talks
// to the network.

import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, protocol, shell } from 'electron';

const SCHEME = 'app';
const HOST = 'megacars';
const here = dirname(fileURLToPath(import.meta.url));

// dist/ sits next to desktop/ in development; a build packs it into
// resources/dist (electron-builder extraResources).
const DIST = app.isPackaged ? join(process.resourcesPath, 'dist') : join(here, '..', 'dist');

// Correct content types for everything the game loads. Tracker modules
// (.xm/.mod/.it/.s3m) are sent as application/octet-stream so libopenmpt
// can fetch them as raw bytes.
const MIME = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.xm': 'application/octet-stream',
  '.mod': 'application/octet-stream',
  '.it': 'application/octet-stream',
  '.s3m': 'application/octet-stream',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
}));

// A request for the app scheme: a file in dist/ (and only there).
async function serve(url) {
  let file = null;
  try {
    const u = new URL(url);
    if (u.hostname !== HOST) return new Response('not found', { status: 404 });
    // '' or '/' is the page itself; the game uses only query strings
    // (?t=CODE, ?room=CODE) on the root path.
    const p = decodeURIComponent(u.pathname) || '/';
    file = normalize(join(DIST, p === '/' ? 'index.html' : p));
    if (!file.startsWith(DIST + sep)) return new Response('forbidden', { status: 403 });
    const st = await stat(file).catch(() => null);
    // A directory maps to its index.html, like a static server.
    if (st?.isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    return new Response(body, { headers: { 'content-type': MIME.get(extname(file)) ?? 'application/octet-stream' } });
  } catch {
    return new Response('not found', { status: 404 });
  }
}

// Must be called before the app is ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
  },
]);

/** Creates and shows the game window. */
function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    backgroundColor: '#000000',
    title: 'Megacars',
    useContentSize: true,
    autoHideMenuBar: true, // menu bar hidden on Windows and Linux (Alt shows it)
    icon: process.platform === 'linux' ? join(here, 'build', 'icon.png') : undefined,
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false,
    },
  });
  win.removeMenu();

  // F11 toggles fullscreen (macOS has its own fullscreen shortcut).
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });

  // No remote content in the page: anything that would leave the app scheme
  // is stopped, and web links open in the system browser instead. Other
  // schemes (file:, custom protocol handlers) are never handed to the OS.
  const isApp = (url) => url.startsWith(`${SCHEME}://${HOST}/`);
  const openWebLink = (url) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isApp(url)) openWebLink(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isApp(url)) {
      event.preventDefault();
      openWebLink(url);
    }
  });

  void win.loadURL(`${SCHEME}://${HOST}/`);
  return win;
}

// One instance at a time: a second launch just focuses the first.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    protocol.handle(SCHEME, (request) => serve(request.url));
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => app.quit());
}
