// Text-mode formatting (mode 80x25): word wrap, hard wrap and ASCII art.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wrap, hardWrap, lineLength } from '../../site/web/crt/ttyformat.mjs';
import { asciiArt, ASCII_RAMP } from '../../site/build/phosphor-image.mjs';

const text = (lines) => lines.map((l) => l.map((s) => s.t).join(''));

test('wrap: words never cross the width, hanging indent on later lines', () => {
  const segs = [{ t: 'Distributed process orchestration that scales per partition and handles tens of thousands of instances.' }];
  const lines = wrap(segs, 30, { first: '- ', indent: 2 });
  assert.ok(lines.every((l) => lineLength(l) <= 30));
  assert.match(text(lines)[0], /^- Distributed/);
  assert.ok(text(lines).slice(1).every((l) => l.startsWith('  ') && !l.startsWith('   ')));
  assert.equal(text(lines).join(' ').replace(/\s+/g, ' ').replace(/^- /, ''), segs[0].t);
});

test('wrap: a word longer than the line is split, styles and targets are kept', () => {
  const ref = {};
  const lines = wrap([{ t: 'see ' }, { t: 'a-very-long-link-text-that-does-not-fit', c: 'link', ref }], 16);
  assert.ok(lines.every((l) => lineLength(l) <= 16));
  assert.ok(lines.flat().filter((s) => s.c === 'link').every((s) => s.ref === ref));
});

test('hardWrap keeps spacing and breaks at exactly the width', () => {
  const lines = hardWrap([{ t: 'a  b'.repeat(30) }], 80);
  assert.deepEqual(lines.map(lineLength), [80, 40]);
  assert.equal(text(lines).join(''), 'a  b'.repeat(30));
});

test('asciiArt: keeps proportions for 2:1 text cells, dark is space, bright is the last ramp char', () => {
  const width = 200, height = 100;
  const indices = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) indices[y * width + x] = x >= 100 ? 15 : 0;
  const art = asciiArt({ width, height, indices }, { maxCols: 64 });
  assert.equal(Math.max(...art.map((l) => l.length)), 64);
  assert.equal(art.length, Math.round((64 * 100) / 200 / (1.25 / 0.6)));
  for (const l of art) assert.match(l, new RegExp(`^ {32}\\${ASCII_RAMP.at(-1)}{32}$`));
});

test('termLine: a long table row wraps under its last column instead of mid-word', async () => {
  const { termLine } = await import('../../site/web/crt/ttyformat.mjs');
  const row = '-  273222  2026-11-30  dmn-decision-table.png         2476×900 DMN decision table for a loan application, modelled in Camunda';
  const lines = termLine([{ t: row }], 80).map((l) => l.map((s) => s.t).join(''));
  const col = row.indexOf('2476');
  assert.ok(lines.length > 1);
  assert.ok(lines.every((l) => l.length <= 80));
  for (const l of lines.slice(1)) assert.equal(l.search(/\S/), col);
  assert.equal(lines.join(' ').replace(/\s+/g, ' '), row.replace(/\s+/g, ' '));
});
