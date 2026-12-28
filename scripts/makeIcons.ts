// `npm run icons`: makes the app icons from public/icons/icon-512.png with
// nothing but Node (PNG decode/encode via zlib, box-filter resampling):
//   desktop/build/icon.icns  - macOS (PNG entries ic11/ic12/ic07/ic08/ic09)
//   desktop/build/icon.ico   - Windows (BMP entries + a 256 PNG entry)
//   desktop/build/icon.png   - Linux window icon
//   android/app/src/main/res/mipmap-*/ic_launcher*.png - Android
//   ios/App/App/Assets.xcassets - iPhone icon and launch image
// The generated files are committed, so builds don't need to run this.

import { deflateSync, inflateSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

interface Rgba {
  width: number;
  height: number;
  data: Uint8Array; // RGBA, 4 bytes per pixel
}

const SOURCE = 'public/icons/icon-512.png';
const OUT_DIR = 'desktop/build';

// --- PNG ---

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Decodes an 8-bit non-interlaced RGB(A) PNG. */
function decodePng(bytes: Uint8Array): Rgba {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 8 || !sig.every((b, i) => bytes[i] === b)) throw new Error('not a PNG');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let w = 0;
  let h = 0;
  let bpp = 0;
  const idat: Uint8Array[] = [];
  let off = 8;
  while (off < bytes.length) {
    const len = dv.getUint32(off);
    const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
    const data = bytes.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = dv.getUint32(off + 8);
      h = dv.getUint32(off + 12);
      const depth = bytes[off + 16];
      const colorType = bytes[off + 17];
      const interlace = bytes[off + 20];
      if (depth !== 8 || interlace !== 0 || (colorType !== 6 && colorType !== 2)) {
        throw new Error(`unsupported PNG (bit depth ${depth}, colour type ${colorType}, interlace ${interlace})`);
      }
      bpp = colorType === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (!w || !bpp || !idat.length) throw new Error('broken PNG');
  const raw = inflateSync(Buffer.concat(idat.map((b) => Buffer.from(b))));
  const out = new Uint8Array(w * h * 4);
  const stride = w * bpp;
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    const row = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      // Unfilter into the front of raw. The decoded rows have no filter
      // byte, so the pixel above is exactly one stride back.
      const encoded = raw[row + x];
      const i = y * stride + x;
      const left = x >= bpp ? raw[i - bpp] : 0;
      const up = y > 0 ? raw[i - stride] : 0;
      const ul = y > 0 && x >= bpp ? raw[i - stride - bpp] : 0;
      let v: number;
      switch (filter) {
        case 0: v = encoded; break;
        case 1: v = encoded + left; break;
        case 2: v = encoded + up; break;
        case 3: v = encoded + ((left + up) >> 1); break;
        default: v = encoded + paeth(left, up, ul); break;
      }
      raw[i] = v & 0xff;
    }
  }
  for (let p = 0; p < w * h; p++) {
    out[p * 4] = raw[p * bpp];
    out[p * 4 + 1] = raw[p * bpp + 1];
    out[p * 4 + 2] = raw[p * bpp + 2];
    out[p * 4 + 3] = bpp === 4 ? raw[p * bpp + 3] : 255;
  }
  return { width: w, height: h, data: out };
}

/** iOS app icons require RGB without an alpha channel. */
function encodePng(img: Rgba, rgbOnly = false): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = rgbOnly ? 2 : 6;
  const pixels = rgbOnly ? img.data.filter((_, i) => i % 4 !== 3) : img.data;
  const stride = img.width * (rgbOnly ? 3 : 4);
  const raw = Buffer.alloc(img.height * (stride + 1));
  for (let y = 0; y < img.height; y++) {
    // Filter 0 (None) for every row: icons are small, size barely matters.
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Box-filter downscale (area average, alpha-weighted). */
function resample(src: Rgba, w: number, h: number): Rgba {
  if (src.width === w && src.height === h) return src;
  const out = new Uint8Array(w * h * 4);
  const sx = src.width / w;
  const sy = src.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = y * sy;
    const y1 = y0 + sy;
    for (let x = 0; x < w; x++) {
      const x0 = x * sx;
      const x1 = x0 + sx;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) {
        const wy = Math.min(y1, yy + 1) - Math.max(y0, yy);
        if (wy <= 0) continue;
        for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
          const wx = Math.min(x1, xx + 1) - Math.max(x0, xx);
          if (wx <= 0) continue;
          const wgt = wx * wy;
          const i = (yy * src.width + xx) * 4;
          const al = src.data[i + 3] / 255;
          r += src.data[i] * al * wgt;
          g += src.data[i + 1] * al * wgt;
          b += src.data[i + 2] * al * wgt;
          a += al * wgt;
        }
      }
      const o = (y * w + x) * 4;
      out[o + 3] = a > 0 ? Math.round((a / (sx * sy)) * 255) : 0;
      out[o] = a > 0 ? Math.round(r / a) : 0;
      out[o + 1] = a > 0 ? Math.round(g / a) : 0;
      out[o + 2] = a > 0 ? Math.round(b / a) : 0;
    }
  }
  return { width: w, height: h, data: out };
}

// --- ICO (BMP entries for small sizes, one PNG entry for 256) ---

function icoBmp(img: Rgba): Buffer {
  const { width: w, height: h } = img;
  const maskRow = Math.ceil(w / 32) * 4;
  const out = Buffer.alloc(40 + w * h * 4 + maskRow * h);
  out.writeUInt32LE(40, 0); // BITMAPINFOHEADER
  out.writeInt32LE(w, 4);
  out.writeInt32LE(h * 2, 8); // colour data + (empty) AND mask
  out.writeUInt16LE(1, 12); // planes
  out.writeUInt16LE(32, 14); // bits per pixel
  out.writeUInt32LE(w * h * 4, 20);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const o = 40 + ((h - 1 - y) * w + x) * 4; // bottom-up, BGRA
      out[o] = img.data[i + 2];
      out[o + 1] = img.data[i + 1];
      out[o + 2] = img.data[i];
      out[o + 3] = img.data[i + 3];
    }
  }
  return out;
}

function writeIco(path: string, src: Rgba, sizes: number[]): void {
  const entries = sizes.map((s) => {
    const img = resample(src, s, s);
    const data = s >= 128 ? encodePng(img) : icoBmp(img);
    return { size: s, data };
  });
  const header = Buffer.alloc(6 + entries.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(entries.length, 4);
  let offset = header.length;
  entries.forEach((e, i) => {
    const o = 6 + i * 16;
    header[o] = e.size >= 256 ? 0 : e.size; // 0 = 256
    header[o + 1] = e.size >= 256 ? 0 : e.size;
    header.writeUInt16LE(1, o + 4); // planes
    header.writeUInt16LE(32, o + 6); // bit count
    header.writeUInt32LE(e.data.length, o + 8);
    header.writeUInt32LE(offset, o + 12);
    offset += e.data.length;
  });
  writeFileSync(path, Buffer.concat([header, ...entries.map((e) => e.data)]));
}

// --- ICNS (PNG entries) ---

const ICNS_TYPES: [type: string, size: number][] = [
  ['ic11', 32],
  ['ic12', 64],
  ['ic07', 128],
  ['ic08', 256],
  ['ic09', 512],
];

function writeIcns(path: string, src: Rgba): void {
  const parts = ICNS_TYPES.map(([type, size]) => {
    const png = encodePng(resample(src, size, size));
    const entry = Buffer.alloc(8 + png.length);
    entry.write(type, 0, 'ascii');
    entry.writeUInt32BE(8 + png.length, 4);
    png.copy(entry, 8);
    return entry;
  });
  const total = parts.reduce((n, p) => n + p.length, 8);
  const out = Buffer.alloc(8);
  out.write('icns', 0, 'ascii');
  out.writeUInt32BE(total, 4);
  writeFileSync(path, Buffer.concat([out, ...parts]));
}

// --- Android launcher icons (android/app/src/main/res/mipmap-*) ---

/** The icon drawn on the game's navy, scaled to a `k` share of the canvas. */
function onBackground(src: Rgba, size: number, k: number): Rgba {
  const bg: [number, number, number] = [10, 12, 26];
  const inner = Math.max(1, Math.round(size * k));
  const img = resample(src, inner, inner);
  const out = new Uint8Array(size * size * 4);
  const off = Math.floor((size - inner) / 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const onIcon = y >= off && y < off + inner && x >= off && x < off + inner;
      if (!onIcon) {
        out[o] = bg[0];
        out[o + 1] = bg[1];
        out[o + 2] = bg[2];
        out[o + 3] = 255;
        continue;
      }
      const i = ((y - off) * inner + (x - off)) * 4;
      const a = img.data[i + 3] / 255;
      out[o] = Math.round(img.data[i] * a + bg[0] * (1 - a));
      out[o + 1] = Math.round(img.data[i + 1] * a + bg[1] * (1 - a));
      out[o + 2] = Math.round(img.data[i + 2] * a + bg[2] * (1 - a));
      out[o + 3] = 255;
    }
  }
  return { width: size, height: size, data: out };
}

/** Round version of an already-opaque square icon (circular alpha mask). */
function toRound(img: Rgba): Rgba {
  const out = new Uint8Array(img.data);
  const c = (img.width - 1) / 2;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const d = Math.hypot(x - c, y - c) / (img.width / 2);
      if (d <= 0.97) continue;
      const a = Math.max(0, Math.min(1, (1 - d) / 0.06));
      const o = (y * img.width + x) * 4;
      out[o + 3] = Math.round(out[o + 3] * a);
    }
  }
  return { width: img.width, height: img.height, data: out };
}

/** The icon alone (transparent around it) on an adaptive-icon layer canvas. */
function onCanvas(src: Rgba, size: number, k: number): Rgba {
  const inner = Math.max(1, Math.round(size * k));
  const img = resample(src, inner, inner);
  const out = new Uint8Array(size * size * 4);
  const off = Math.floor((size - inner) / 2);
  for (let y = 0; y < inner; y++) {
    for (let x = 0; x < inner; x++) {
      const i = (y * inner + x) * 4;
      const o = ((y + off) * size + (x + off)) * 4;
      out[o] = img.data[i];
      out[o + 1] = img.data[i + 1];
      out[o + 2] = img.data[i + 2];
      out[o + 3] = img.data[i + 3];
    }
  }
  return { width: size, height: size, data: out };
}

const DENSITIES: [name: string, launcher: number][] = [
  ['mdpi', 48],
  ['hdpi', 72],
  ['xhdpi', 96],
  ['xxhdpi', 144],
  ['xxxhdpi', 192],
];

/** Splash screens: the icon on the game's navy, one per density. */
const SPLASH: [dir: string, w: number, h: number][] = [
  ['drawable', 480, 320],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
];

function writeAndroidIcons(src: Rgba): void {
  const res = 'android/app/src/main/res';
  if (!existsSync('android/app/src/main/AndroidManifest.xml')) return; // no android/ checkout
  for (const [name, launcher] of DENSITIES) {
    const dir = `${res}/mipmap-${name}`;
    mkdirSync(dir, { recursive: true });
    const fgSize = Math.round((launcher / 48) * 108); // 108dp adaptive layer
    writeFileSync(`${dir}/ic_launcher.png`, encodePng(onBackground(src, launcher, 0.9)));
    writeFileSync(`${dir}/ic_launcher_round.png`, encodePng(toRound(onBackground(src, launcher, 0.9))));
    // The drawing must sit in the 66/108dp safe zone of the layer.
    writeFileSync(`${dir}/ic_launcher_foreground.png`, encodePng(onCanvas(src, fgSize, 0.62)));
  }
  for (const [dir, w, h] of SPLASH) {
    const icon = Math.round(Math.min(w, h) * 0.7);
    const img = onCanvas(src, icon, 1);
    const out = new Uint8Array(w * h * 4);
    const bg: [number, number, number] = [10, 12, 26];
    const ox = Math.floor((w - icon) / 2);
    const oy = Math.floor((h - icon) / 2);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        const onIcon = x >= ox && x < ox + icon && y >= oy && y < oy + icon;
        if (!onIcon) {
          out[o] = bg[0];
          out[o + 1] = bg[1];
          out[o + 2] = bg[2];
          out[o + 3] = 255;
          continue;
        }
        const i = ((y - oy) * icon + (x - ox)) * 4;
        const a = img.data[i + 3] / 255;
        out[o] = Math.round(img.data[i] * a + bg[0] * (1 - a));
        out[o + 1] = Math.round(img.data[i + 1] * a + bg[1] * (1 - a));
        out[o + 2] = Math.round(img.data[i + 2] * a + bg[2] * (1 - a));
        out[o + 3] = 255;
      }
    }
    mkdirSync(`${res}/${dir}`, { recursive: true });
    writeFileSync(`${res}/${dir}/splash.png`, encodePng({ width: w, height: h, data: out }));
  }
}

// ---

mkdirSync(OUT_DIR, { recursive: true });
const src = decodePng(readFileSync(SOURCE));
if (src.width !== 512 || src.height !== 512) throw new Error('expected a 512x512 source icon');
writeIcns(`${OUT_DIR}/icon.icns`, src);
writeIco(`${OUT_DIR}/icon.ico`, src, [16, 24, 32, 48, 64, 128, 256]);
writeFileSync(`${OUT_DIR}/icon.png`, encodePng(resample(src, 256, 256)));
writeAndroidIcons(src);
const assets = 'ios/App/App/Assets.xcassets';
if (existsSync(assets)) {
  writeFileSync(`${assets}/AppIcon.appiconset/AppIcon.png`, encodePng(onBackground(src, 1024, 1), true));
  writeFileSync(`${assets}/Splash.imageset/Splash.png`, encodePng(onBackground(src, 1024, 0.7), true));
}
console.log(`wrote ${OUT_DIR}/icon.icns, icon.ico and icon.png from ${SOURCE}`);
