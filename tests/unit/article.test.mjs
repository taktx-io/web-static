import { test } from 'node:test';
import assert from 'node:assert/strict';
import { head } from '../../site/build/render.mjs';

const strings = { locale: 'en_GB' };

test('pages are og:type website by default', () => {
  const h = head({ title: 'T', description: 'D', lang: 'en', canonical: '/en/', alternates: [], strings });
  assert.match(h, /og:type" content="website"/);
  assert.doesNotMatch(h, /article:published_time/);
});

test('insights articles carry og:type article, publication date and author', () => {
  const h = head({ title: 'T', description: 'D', lang: 'en', canonical: '/en/insights/x/', alternates: [], strings,
    article: { published: '2026-01-02', author: 'TaktX' } });
  assert.match(h, /og:type" content="article"/);
  assert.match(h, /article:published_time" content="2026-01-02"/);
  assert.match(h, /name="author" content="TaktX"/);
});
