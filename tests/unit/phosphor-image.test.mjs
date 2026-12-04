import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { renderPhosphor, encodeIndexedPng, renderWidthFor, PALETTE, LEVELS, decodeImage } from '../../site/build/phosphor-image.mjs';

const synthetic = (w, h, f) => {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b, a = 255] = f(x, y); const i = (y * w + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
  }
  return { width: w, height: h, data };
};
const gradient = synthetic(800, 400, (x) => { const v = Math.round((x / 799) * 255); return [v, v / 2, 255 - v]; });

test('palette: 16 phosphor-green levels from the screen colour upward', () => {
  assert.equal(PALETTE.length, LEVELS);
  assert.deepEqual(PALETTE[0], [0x0b, 0x15, 0x0e]);
  for (let i = 1; i < LEVELS; i++) assert.ok(PALETTE[i][1] >= PALETTE[i - 1][1], 'green rises monotonically');
  for (const [r, g, b] of PALETTE) assert.ok(g >= r && g >= b, 'every level is green-dominant');
});

test('render width stays within 320–480 logical px for landscape, smaller for portraits, never upscales', () => {
  assert.equal(renderWidthFor(1200, 600), 360);
  assert.equal(renderWidthFor(245, 470), 122);
  assert.equal(renderWidthFor(300, 100), 150);
  const out = renderPhosphor(gradient);
  assert.equal(out.width, 360);
  assert.equal(out.height, 180);
});

test('only palette colours, at most 16 distinct values, and dithering produces in-between levels', () => {
  const out = renderPhosphor(gradient);
  const seen = new Set();
  for (let i = 0; i < out.data.length; i += 4) seen.add(`${out.data[i]},${out.data[i + 1]},${out.data[i + 2]}`);
  const allowed = new Set(PALETTE.map((c) => c.join(',')));
  for (const c of seen) assert.ok(allowed.has(c), c);
  assert.ok(seen.size > 8 && seen.size <= LEVELS, `${seen.size} levels`);
  // A flat tone between two levels is dithered into both: ordered dithering.
  const flat = renderPhosphor(synthetic(400, 200, (x) => (x < 200 ? [0, 0, 0] : x < 300 ? [110, 110, 110] : [255, 255, 255])));
  const mid = new Set();
  for (let y = 10; y < 20; y++) for (let x = 110; x < 140; x++) mid.add(flat.indices[y * flat.width + x]);
  assert.ok(mid.size >= 2, 'mid tone is dithered');
});

test('deterministic', () => {
  const a = renderPhosphor(gradient); const b = renderPhosphor(gradient);
  assert.deepEqual(Buffer.from(a.indices), Buffer.from(b.indices));
});

test('light UI screenshots are inverted automatically; dark photos are not; overridable', () => {
  const light = synthetic(600, 300, (x, y) => ((x % 50 < 2 || y % 40 < 2) ? [40, 40, 40] : [250, 250, 250]));
  const dark = synthetic(600, 300, (x, y) => ((x % 50 < 2) ? [230, 230, 230] : [20, 30, 25]));
  assert.equal(renderPhosphor(light).inverted, true);
  assert.equal(renderPhosphor(dark).inverted, false);
  assert.equal(renderPhosphor(light, { invert: false }).inverted, false);
  const inv = renderPhosphor(light);
  const counts = new Array(LEVELS).fill(0);
  for (const i of inv.indices) counts[i]++;
  assert.ok(counts.slice(0, 4).reduce((a, b) => a + b) > inv.indices.length / 2, 'mostly dark after inversion');
});

test('transparent pixels are composited over the screen colour', () => {
  const out = renderPhosphor(synthetic(400, 200, (x) => (x < 200 ? [255, 255, 255, 0] : [255, 255, 255, 255])), { invert: false });
  assert.equal(out.indices[5 * out.width + 10], 0);
  assert.equal(out.indices[5 * out.width + 190], LEVELS - 1);
});

test('the indexed PNG decodes to the same pixels and is small', () => {
  const out = renderPhosphor(gradient);
  const png = encodeIndexedPng(out);
  const back = PNG.sync.read(png);
  assert.equal(back.width, out.width);
  assert.equal(back.height, out.height);
  for (let i = 0; i < out.data.length; i += 997 * 4) assert.deepEqual([...back.data.subarray(i, i + 3)], [...out.data.subarray(i, i + 3)]);
  assert.ok(png.length < out.width * out.height, `${png.length} B`);
});

test('real product images decode and render', () => {
  for (const f of ['site/assets/images/babbl.jpg', 'src/assets/images/screenshots/dmn.png']) {
    const out = renderPhosphor(decodeImage(new URL(`../../${f}`, import.meta.url).pathname));
    assert.ok(out.width <= 360 && out.width >= 100, f);
  }
});
