// electron-builder's afterPack hook: writes the Flatpak's AppStream metadata
// with this build's version and date to release/flatpak-metadata/.
//
// Software centers and `flatpak list` read the catalog in share/app-info.
// flatpak-builder composes it from the metainfo, but electron-builder builds
// Flatpaks without that step.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const ID = 'ch.lkmc.megacars';

export default async function afterPack({ electronPlatformName, outDir, packager }) {
  if (electronPlatformName !== 'linux') return;

  const day = new Date().toISOString().slice(0, 10);
  const template = await readFile(join(packager.projectDir, 'desktop', 'build', `${ID}.metainfo.xml`), 'utf8');
  const metainfo = template.replace('@VERSION@', packager.appInfo.version).replace('@DATE@', day);
  const component = metainfo
    .slice(metainfo.indexOf('<component'))
    .replace(`date="${day}"`, `timestamp="${Date.parse(day) / 1000}"`)
    .replace('</component>', `  <icon type="stock">${ID}</icon>\n</component>`);

  const share = join(outDir, 'flatpak-metadata', 'share');
  await mkdir(join(share, 'metainfo'), { recursive: true });
  await mkdir(join(share, 'app-info', 'xmls'), { recursive: true });
  await writeFile(join(share, 'metainfo', `${ID}.metainfo.xml`), metainfo);
  await writeFile(
    join(share, 'app-info', 'xmls', `${ID}.xml.gz`),
    gzipSync(`<?xml version="1.0" encoding="UTF-8"?>\n<components version="1.0" origin="${ID}">\n${component}</components>\n`),
  );
}
