// Writes the HDR versions of the CRT beam and dot: 16-bit RGBA PNGs tagged with a cICP chunk
// (BT.2020 primaries, PQ transfer, full range), so a browser on an HDR display shows them brighter
// than SDR white. Browsers without HDR use the SDR CSS (crt.css only picks these up under
// `@media (dynamic-range: high)`). Run: node tools/hdr-assets.mjs → site/assets/crt/*.png
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'assets', 'crt');

// SMPTE ST 2084 (PQ): absolute luminance in nits → signal 0..1.
export function pq(nits) {
  const m1 = 2610 / 16384, m2 = 2523 / 4096 * 128, c1 = 3424 / 4096, c2 = 2413 / 4096 * 32, c3 = 2392 / 4096 * 32;
  const y = Math.pow(Math.max(0, nits) / 10000, m1);
  return Math.pow((c1 + c2 * y) / (1 + c3 * y), m2);
}

function chunk(type, data) {
  const t = Buffer.from(type, 'latin1');
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0);
  return Buffer.concat([len, t, data, crc]);
}

// pixel(x, y) → [r, g, b, a]: r/g/b in nits (linear light, BT.2020 primaries), a 0..1.
export function png(w, h, pixel) {
  const raw = Buffer.alloc(h * (1 + w * 8));
  let o = 0;
  for (let y = 0; y < h; y++) {
    raw[o++] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = pixel(x, y);
      for (const v of [pq(r), pq(g), pq(b), a]) { raw.writeUInt16BE(Math.round(Math.min(1, Math.max(0, v)) * 65535), o); o += 2; }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 16; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const cicp = Buffer.from([9, 16, 0, 1]); // BT.2020, PQ, RGB, full range
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('cICP', cicp), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// P1-like phosphor green in BT.2020 (relative), and the near-white core of a hot spot.
const GREEN = [0.18, 1, 0.38];
const CORE = [0.78, 1, 0.84];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Light at distance d (px) from the centre line/point: a hot core and a wide halo.
function light(d, coreSigma, haloSigma, peak) {
  const core = Math.exp(-(d * d) / (2 * coreSigma * coreSigma));
  const halo = Math.exp(-(d * d) / (2 * haloSigma * haloSigma));
  const nits = peak * core + 160 * halo;
  const colour = mix(GREEN, CORE, core);
  const a = Math.min(1, core + halo * 0.85);
  return [...colour.map((c) => c * nits), a];
}

export const ASSETS = {
  // 32 px tall, stretched horizontally: the scan line at about 1000 nits.
  'beam-hdr.png': () => png(64, 32, (x, y) => light(Math.abs(y + 0.5 - 16), 1.2, 6, 1000)),
  // 96×96: the last dot, a little hotter.
  'dot-hdr.png': () => png(96, 96, (x, y) => light(Math.hypot(x + 0.5 - 48, y + 0.5 - 48), 3, 14, 1200)),
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(out, { recursive: true });
  for (const [name, make] of Object.entries(ASSETS)) {
    const buf = make();
    writeFileSync(join(out, name), buf);
    console.log(`${name}: ${buf.length} bytes`);
  }
}
