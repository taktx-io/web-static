// WCAG 2.x contrast of the design tokens that carry essential text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../site/brand/tokens.css', import.meta.url), 'utf8');
const token = (name) => {
  const m = new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(css);
  if (!m) throw new Error(`token ${name} missing`);
  return m[1];
};
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('brief token values are unchanged', () => {
  assert.equal(token('phosphor'), '#79FFAA');
  assert.equal(token('print-green'), '#17663A');
  assert.equal(token('void'), '#080E0B');
  assert.equal(token('screen'), '#0B150E');
});

for (const fg of ['text', 'reading', 'meta', 'phosphor', 'frame-label', 'error']) {
  for (const bg of ['void', 'screen', 'panel', 'surface']) {
    test(`--${fg} on --${bg} meets WCAG AA (4.5:1)`, () => {
      const c = contrast(token(fg), token(bg));
      assert.ok(c >= 4.5, `${c.toFixed(2)}:1`);
    });
  }
}

test('print green on white meets WCAG AA', () => {
  assert.ok(contrast(token('print-green'), '#FFFFFF') >= 4.5);
});
