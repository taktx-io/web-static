// Builds the real content into a temp directory and checks the output as a crawler would see it.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, readdirSync, statSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { buildSite } from '../../site/build.mjs';
import { privateFindings } from '../../tools/private-check.mjs';
import { loadContent } from '../../site/build/content.mjs';

const out = mkdtempSync(join(tmpdir(), 'taktx-site-'));
let pages;
before(async () => { ({ pages } = await buildSite({ outDir: out, log: () => {} })); });

const read = (url) => readFileSync(join(out, url, url.endsWith('.html') ? '' : 'index.html'), 'utf8');
const walk = (d) => readdirSync(d).flatMap((n) => statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]);

test('one page per document and language', () => {
  const content = loadContent(new URL('../../site/content', import.meta.url).pathname);
  const n = content.langs.nl.docs.size;
  assert.equal(pages.length, n * 2);
  assert.ok(pages.includes('/') && pages.includes('/en/'));
  assert.ok(pages.includes('/expertise/software-architecture/') && pages.includes('/en/products/flow/'));
});

test('every page has title, description, canonical, alternates and lang', () => {
  for (const url of pages) {
    const html = read(url);
    const lang = url.startsWith('/en/') ? 'en' : 'nl';
    assert.match(html, new RegExp(`<html lang="${lang}">`), url);
    assert.match(html, /<title>[^<]+<\/title>/, url);
    assert.match(html, /<meta name="description" content="[^"]{20,}">/, url);
    assert.ok(html.includes(`<link rel="canonical" href="https://taktx.io${url}">`), `${url} canonical`);
    for (const h of ['nl', 'en', 'x-default']) assert.match(html, new RegExp(`hreflang="${h}" href="https://taktx.io/`), `${url} ${h}`);
    assert.match(html, /<meta property="og:image"/, url);
    assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1, `${url} has one h1`);
  }
});

test('every internal link and asset in the output exists', () => {
  const missing = [];
  for (const file of walk(out).filter((f) => f.endsWith('.html') && !f.endsWith('404.html'))) {
    const html = readFileSync(file, 'utf8');
    for (const [, href] of html.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
      if (href.startsWith('/flow')) continue; // the Angular site, composed in later
      const target = join(out, href);
      const ok = href.endsWith('/') ? existsSync(join(target, 'index.html')) : existsSync(target);
      if (!ok) missing.push(`${relative(out, file)} → ${href}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('documents read without JavaScript: content is in the HTML, not injected', () => {
  const html = read('/en/expertise/software-architecture/');
  assert.match(html, /<article class="page" lang="en">/);
  assert.match(html, /Designing and modernising systems that have to keep working/);
  assert.match(html, /<a class="side-link" href="\/en\/products\/"/);
});

test('directory pages list their children', () => {
  const html = read('/products/');
  for (const p of ['flow', 'babbl', 'vroemmm', 'goesb', 'terra-formata']) assert.ok(html.includes(`href="/products/${p}/"`), p);
});

test('product images: phosphor version exists, links to the untouched original, sits in the VFS', () => {
  const vfs = JSON.parse(readFileSync(join(out, 'assets', 'vfs.en.json'), 'utf8'));
  assert.ok(vfs.images.length >= 7);
  for (const img of vfs.images) {
    assert.ok(existsSync(join(out, img.mono)), img.mono);
    assert.match(img.mono, /^\/assets\/phosphor\/[\w-]+-[0-9a-f]{10}\.png$/);
    const original = img.src.startsWith('/flow/') ? new URL(`../../src/${img.src.slice(6)}`, import.meta.url).pathname : join(out, img.src);
    assert.ok(existsSync(original), img.src);
    assert.ok(img.monoWidth <= 360 && img.alt.length > 10, img.path);
    const page = read(vfs.docs.find((d) => d.path === img.doc).url);
    assert.ok(page.includes(`src="${img.mono}"`), `${img.doc} shows ${img.mono}`);
    assert.ok(page.includes(`href="${img.src}" data-cmd="view ~/${img.path} --color"`), `${img.doc} links the original`);
    assert.ok(page.includes(`width="${img.monoWidth * 2}" height="${img.monoHeight * 2}"`), 'shown at 2x, aspect ratio reserved');
  }
  assert.ok(read('/en/products/babbl/').includes('Concept image, not a photo of an existing product.'));
  assert.ok(vfs.images.some((i) => i.path === 'products/flow/instance-monitor.png'));
});

test('sitemap lists every page and the /flow/ site', () => {
  const xml = readFileSync(join(out, 'sitemap.xml'), 'utf8');
  for (const url of pages) assert.ok(xml.includes(`<loc>https://taktx.io${url}</loc>`), url);
  assert.ok(xml.includes('<loc>https://taktx.io/flow/</loc>'));
  assert.ok(xml.includes('<loc>https://taktx.io/flow/documentation</loc>'));
});

test('404.html carries the old-URL redirects but no longer sends /about and /contact to /flow/', () => {
  const html = readFileSync(join(out, '404.html'), 'utf8');
  for (const p of ['/pricing', '/features', '/documentation', '/why-taktx', '/case-studies', '/blog']) assert.ok(html.includes(`"${p}"`), p);
  assert.ok(!html.includes('"/about"') && !html.includes('"/contact"'));
  assert.match(html, /noindex/);
});

test('VFS manifest and corpus are generated per language', () => {
  for (const lang of ['nl', 'en']) {
    const vfs = JSON.parse(readFileSync(join(out, 'assets', `vfs.${lang}.json`), 'utf8'));
    assert.equal(vfs.lang, lang);
    assert.ok(vfs.docs.every((d) => d.path && d.url && d.title && d.size > 0));
    const corpus = JSON.parse(readFileSync(join(out, 'assets', `corpus.${lang}.json`), 'utf8'));
    assert.equal(corpus.docs.length, vfs.docs.length);
  }
});

test('no private or forbidden content leaks into the public output', () => {
  const all = walk(out).filter((f) => /\.(html|json)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
  // Phrases ruled out by the brief (not private):
  for (const s of ['Sinds 1995', 'since 1995', '30+ jaar', 'medium.com/@eric.hendriks']) assert.ok(!all.includes(s), s);
  // Private data: checked by hash and by pattern, so this test does not contain it either.
  assert.deepEqual(privateFindings(all.replace(/<[^>]+>/g, ' ')), []);
});

test('the content loader rejects unknown front-matter fields and unpaired trees', () => {
  const dir = mkdtempSync(join(tmpdir(), 'taktx-content-'));
  cpSync(new URL('../../site/content', import.meta.url).pathname, dir, { recursive: true });
  writeFileSync(join(dir, 'nl', 'extra.md'), '---\ntitle: x\nlabel: x\ndescription: x\nupdated: 2026-01-01\n---\n# x\n');
  assert.throws(() => loadContent(dir), /differ/);
  writeFileSync(join(dir, 'en', 'extra.md'), '---\ntitle: x\nlabel: x\ndescription: x\nupdated: 2026-01-01\nprice: 10\n---\n# x\n');
  assert.throws(() => loadContent(dir), /unknown field "price"/);
});

test('stage catalogue: same items in both languages, only from published content', () => {
  const cat = Object.fromEntries(['nl', 'en'].map((l) => [l, JSON.parse(readFileSync(join(out, 'assets', `stage.${l}.json`), 'utf8'))]));
  const ids = (l) => cat[l].items.map((i) => i.id).sort();
  assert.deepEqual(ids('nl'), ids('en'));
  for (const id of ['product:flow', 'product:babbl', 'diagram:flow-architecture', 'chart:flow-sustained', 'chart:flow-raw', 'quote:principles-1'])
    assert.ok(ids('en').includes(id), id);
  for (const l of ['nl', 'en']) {
    const docs = new Set(JSON.parse(readFileSync(join(out, 'assets', `vfs.${l}.json`), 'utf8')).docs.map((d) => d.path));
    for (const item of cat[l].items) assert.ok(docs.has(item.doc), `${l} ${item.id}: ${item.doc}`);
    for (const q of cat[l].items.filter((i) => i.kind === 'quote')) assert.equal(q.label, 'view');
    for (const p of cat[l].items.filter((i) => i.kind === 'product')) for (const im of p.images) assert.ok(existsSync(join(out, im.src)), im.src);
  }
});

test('figures render on their pages with caption, source and a data table', () => {
  for (const [url, figs] of [['/en/products/flow/benchmarks/', ['chart:flow-sustained', 'chart:flow-raw']], ['/products/flow/architecture/', ['diagram:flow-architecture']]]) {
    const html = read(url);
    for (const f of figs) assert.ok(html.includes(`data-figure="${f}"`), `${url} ${f}`);
    assert.match(html, /<details class="fig-data">/);
    assert.match(html, /<figcaption>[^]*?<a href="\/flow\//);
  }
});

test('a quote that does not appear in its page fails the build', async () => {
  const { buildCatalogue } = await import('../../site/build/catalogue.mjs');
  const doc = { path: 'principles.md', meta: { quotes: ['Something Eric never wrote here.'] }, text: 'Other text.', figures: [] };
  assert.throws(() => buildCatalogue('en', [doc], { images: [] }), /word for word/);
  const ok = { ...doc, text: 'Other **text**.', meta: { quotes: ['Other text.'] } };
  assert.equal(buildCatalogue('en', [ok], { images: [] }).items[0].id, 'quote:principles-1');
});
