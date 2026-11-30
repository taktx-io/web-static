// Phosphor image renderer (brief §3.5): turns a product photo or screenshot into a monochrome
// phosphor-green picture at reduced resolution, with 16 intensity levels and subtle ordered dithering.
// Runs at build time, so the browser gets a small pre-rendered PNG: no canvas work, nothing to run
// without JavaScript, and crawlers see the same picture. The original file is never changed.
//
//   renderPhosphor({ width, height, data }, { width: 360 }) → { width, height, data } (RGBA)
//
// Pure and deterministic: the same input and options give the same pixels.

import { readFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

export const LEVELS = 16;

// 4×4 Bayer matrix, normalised to (-0.5, 0.5).
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// Dark screen → phosphor green → pale phosphor highlight (tokens --screen, --phosphor, --cursor tint).
const STOPS = [[0, hex('#0B150E')], [0.18, hex('#123B22')], [0.62, hex('#4FC27A')], [0.86, hex('#79FFAA')], [1, hex('#D2FFE2')]];

/** The 16 palette colours, darkest first. */
export const PALETTE = Array.from({ length: LEVELS }, (_, i) => {
  const t = i / (LEVELS - 1);
  let k = 0;
  while (k < STOPS.length - 2 && t > STOPS[k + 1][0]) k++;
  const [t0, c0] = STOPS[k]; const [t1, c1] = STOPS[k + 1];
  const f = (t - t0) / (t1 - t0);
  return c0.map((v, j) => Math.round(v + (c1[j] - v) * f));
});

/** Decode a PNG or JPEG file into RGBA. */
export function decodeImage(file) {
  const buf = readFileSync(file);
  if (buf[0] === 0x89 && buf[1] === 0x50) {
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height, data: png.data };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 256 });
    return { width: img.width, height: img.height, data: img.data };
  }
  throw new Error(`${file}: only PNG and JPEG images are supported`);
}

/** Encode palette indices as a 4-bit indexed PNG with the phosphor palette (16 colours). */
export function encodeIndexedPng({ width, height, indices }) {
  const rowBytes = Math.ceil(width / 2);
  const raw = Buffer.alloc((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    const o = y * (rowBytes + 1); // filter byte 0 (none)
    for (let x = 0; x < width; x += 2) {
      const a = indices[y * width + x];
      const b = x + 1 < width ? indices[y * width + x + 1] : 0;
      raw[o + 1 + (x >> 1)] = (a << 4) | b;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 4; ihdr[9] = 3; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 4-bit, indexed
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('PLTE', Buffer.from(PALETTE.flat())),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Render width: 320–480 logical pixels for landscape images, smaller for portraits; never upscaled. */
export function renderWidthFor(srcWidth, srcHeight) {
  const portrait = srcHeight > srcWidth;
  return Math.max(1, Math.min(portrait ? 130 : 360, Math.floor(srcWidth / 2)));
}

/**
 * @param {{width: number, height: number, data: Uint8Array}} src  RGBA
 * @param {{width?: number, invert?: boolean | 'auto'}} [opts]  invert: light-background images (UI
 *   screenshots) are shown inverted, dark background and bright lines, like a terminal. 'auto' (default)
 *   inverts when most of the picture is light.
 */
export function renderPhosphor(src, opts = {}) {
  const W = opts.width ?? renderWidthFor(src.width, src.height);
  const H = Math.max(1, Math.round((src.height * W) / src.width));
  const bg = PALETTE[0];

  // 1. Area-average downscale to W×H, compositing transparency over the screen colour, to luminance.
  const lum = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy0 = Math.floor((y * src.height) / H); const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * src.height) / H));
    for (let x = 0; x < W; x++) {
      const sx0 = Math.floor((x * src.width) / W); const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * src.width) / W));
      let sum = 0; let n = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          const i = (sy * src.width + sx) * 4;
          const a = src.data[i + 3] / 255;
          const r = src.data[i] * a + bg[0] * (1 - a);
          const g = src.data[i + 1] * a + bg[1] * (1 - a);
          const b = src.data[i + 2] * a + bg[2] * (1 - a);
          sum += 0.2126 * r + 0.7152 * g + 0.0722 * b; n++;
        }
      }
      lum[y * W + x] = sum / n / 255;
    }
  }

  // 2. Auto levels: stretch the 2nd–98th percentile to the full range, so dark photos stay readable.
  const sorted = Float64Array.from(lum).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.98))];
  const span = Math.max(hi - lo, 0.08);
  const median = sorted[Math.floor(sorted.length / 2)];
  const invert = opts.invert === 'auto' || opts.invert === undefined ? median > 0.62 : !!opts.invert;

  // 3. Quantise to 16 levels with subtle ordered dithering, map to the phosphor palette.
  const out = new Uint8Array(W * H * 4);
  const indices = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = Math.min(1, Math.max(0, (lum[y * W + x] - lo) / span));
      if (invert) v = 1 - v;
      const d = BAYER[(y & 3) * 4 + (x & 3)] * 0.85;
      const level = Math.min(LEVELS - 1, Math.max(0, Math.round(v * (LEVELS - 1) + d)));
      indices[y * W + x] = level;
      const c = PALETTE[level];
      const o = (y * W + x) * 4;
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
    }
  }
  return { width: W, height: H, data: out, indices, inverted: invert };
}

/** Character ramp for text mode, from dark (space) to bright. Plain ASCII: every font has it. */
export const ASCII_RAMP = ' .:-=+*#%@';

/**
 * The phosphor render as ASCII art for `mode 80x25`: each character cell averages the palette levels
 * under it. A text cell is 1.25 / 0.6 ≈ 2.1 times taller than wide, so rows are scaled down to keep
 * the picture's proportions.
 * @returns {string[]} lines, trailing spaces removed
 */
export function asciiArt({ width, height, indices }, { maxCols = 64, maxRows = 18, cellAspect = 1.25 / 0.6 } = {}) {
  let cols = Math.min(maxCols, width);
  let rows = Math.round((cols * height) / width / cellAspect);
  if (rows > maxRows) { rows = maxRows; cols = Math.max(8, Math.min(maxCols, Math.round((rows * cellAspect * width) / height))); }
  rows = Math.max(1, rows);
  const lines = [];
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * height) / rows), y1 = Math.max(y0 + 1, Math.floor(((r + 1) * height) / rows));
    let line = '';
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * width) / cols), x1 = Math.max(x0 + 1, Math.floor(((c + 1) * width) / cols));
      let sum = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { sum += indices[y * width + x]; n++; }
      const v = sum / n / (LEVELS - 1);
      line += ASCII_RAMP[Math.min(ASCII_RAMP.length - 1, Math.round(v * (ASCII_RAMP.length - 1)))];
    }
    lines.push(line.replace(/\s+$/, ''));
  }
  // Empty rows at the top and bottom are only background: leave them out.
  while (lines.length > 1 && !lines[0]) lines.shift();
  while (lines.length > 1 && !lines[lines.length - 1]) lines.pop();
  return lines;
}
