// The HDR beam and dot (tools/hdr-assets.mjs): committed files match the generator, are 16-bit
// RGBA PNGs and carry a cICP chunk for BT.2020 + PQ before the image data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ASSETS, pq } from '../../tools/hdr-assets.mjs';

function chunks(buf) {
  const list = []; let o = 8;
  while (o < buf.length) { const len = buf.readUInt32BE(o); list.push({ type: buf.toString('latin1', o + 4, o + 8), data: buf.subarray(o + 8, o + 8 + len) }); o += 12 + len; }
  return list;
}

test('PQ: 0, 100 and 10000 nits', () => {
  assert.ok(pq(0) < 1e-6);
  assert.ok(Math.abs(pq(100) - 0.508) < 0.002);
  assert.ok(Math.abs(pq(10000) - 1) < 1e-9);
});

for (const [name, make] of Object.entries(ASSETS)) {
  test(`${name} is current, 16-bit RGBA, BT.2020/PQ`, () => {
    const file = readFileSync(new URL(`../../site/assets/crt/${name}`, import.meta.url));
    assert.deepEqual(file, make(), 'regenerate with: node tools/hdr-assets.mjs');
    const c = chunks(file);
    assert.equal(c[0].type, 'IHDR');
    assert.equal(c[0].data[8], 16); assert.equal(c[0].data[9], 6);
    const cicp = c.findIndex((x) => x.type === 'cICP');
    assert.ok(cicp > 0 && cicp < c.findIndex((x) => x.type === 'IDAT'));
    assert.deepEqual([...c[cicp].data], [9, 16, 0, 1]);
  });
}
