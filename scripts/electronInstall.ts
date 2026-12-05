// npm 11 does not run a dependency's install scripts unless they are
// allowed, so Electron's postinstall — the step that downloads the Electron
// binary into node_modules/electron/dist — never ran on machines with that
// npm. This script runs it by hand. It does nothing when the binary is
// already there, and nothing at all when Electron isn't installed (a
// server-only install doesn't need it). Run by the `postinstall` hook of
// every npm install / npm ci, and again before every desktop build (see
// `npm run desktop:start` / `desktop:dist`), so a skipped hook can never
// break a build. CI does the same.

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

try {
  const install = require.resolve('electron/install.js');
  if (existsSync(join(dirname(install), 'dist'))) process.exit(0);
  console.log('Electron: its install script was skipped (npm 11 blocks dependency scripts); downloading the binary...');
  await import(pathToFileURL(install).href);
  console.log('Electron binary installed.');
} catch {
  // No Electron in this install (e.g. server-only): nothing to do.
}
