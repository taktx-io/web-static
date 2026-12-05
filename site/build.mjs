#!/usr/bin/env node
// Builds the TaktX company site into dist/site/:
//   one pre-rendered HTML page per document and language (site/content/<lang>/…),
//   the virtual file system manifests (assets/vfs.<lang>.json) the terminal browses,
//   the search/assistant corpus (assets/corpus.<lang>.json),
//   the stage catalogue (assets/stage.<lang>.json: what the stage may show),
//   sitemap.xml, robots.txt, 404.html, the stylesheet and the terminal script.
// See CLAUDE.md for the module layout.

import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as esbuild } from 'esbuild';
import { LANGS, DEFAULT_LANG, SITE_ORIGIN, vpathToUrl } from './lib/routes.mjs';
import { Vfs } from './lib/vfs.mjs';
import { loadContent } from './build/content.mjs';
import { renderMarkdown } from './build/markdown.mjs';
import { renderPage } from './build/render.mjs';
import { renderNotFound } from './build/notfound.mjs';
import { renderImages, imageKey, imageName } from './build/images.mjs';
import { dirOf } from './lib/routes.mjs';
import { buildCatalogue, checkSameIds } from './build/catalogue.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const out = process.env.SITE_OUT ?? join(root, 'dist', 'site');

export async function buildSite({ outDir = out, log = console.log } = {}) {
  const content = loadContent(join(here, 'content'));
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, 'assets'), { recursive: true });
  cpSync(join(here, 'assets'), join(outDir, 'assets'), { recursive: true });
  cpSync(join(here, 'public'), outDir, { recursive: true });

  // Stylesheet: tokens first, then the shell. Plain concatenation, no preprocessor.
  const css = ['brand/tokens.css', 'web/fonts.css', 'web/shell.css', 'web/crt/crt.css']
    .map((f) => `/* ${f} */\n` + readFileSync(join(here, f), 'utf8')).join('\n');
  writeFileSync(join(outDir, 'assets', 'site.css'), css);

  // Terminal script.
  // Terminal script, with code splitting: rarely used parts (the Shatter game) are separate chunks
  // that are only downloaded when needed. Chunk names carry a content hash.
  await esbuild({
    entryPoints: { terminal: join(here, 'web', 'main.mjs') },
    bundle: true, minify: true, format: 'esm', target: ['es2022'], splitting: true,
    outdir: join(outDir, 'assets'), chunkNames: 'chunks/[name]-[hash]', legalComments: 'none', logLevel: 'warning',
  });
  const js = readFileSync(join(outDir, 'assets', 'terminal.js'));
  // pdf.js reads an assignment PDF in the browser (ADR 0009): its worker is a file of its own, loaded
  // only when a PDF is chosen; Apache-2.0, so its licence travels with it.
  const pdfjs = join(root, 'node_modules', 'pdfjs-dist');
  copyFileSync(join(pdfjs, 'build', 'pdf.worker.min.mjs'), join(outDir, 'assets', 'pdf.worker.min.js'));
  mkdirSync(join(outDir, 'assets', 'licenses'), { recursive: true });
  copyFileSync(join(pdfjs, 'LICENSE'), join(outDir, 'assets', 'licenses', 'pdfjs-LICENSE.txt'));
  const version = createHash('sha256').update(css).update(js).digest('hex').slice(0, 10);

  // Phosphor versions of all product images, once per source (both languages share them).
  const allImages = LANGS.flatMap((l) => [...content.langs[l].docs.values()].flatMap((d) => d.meta.images ?? []));
  const rendered = renderImages(root, outDir, allImages);

  const sitemap = [];
  const pages = [];
  const catalogues = [];
  for (const lang of LANGS) {
    const { strings, docs } = content.langs[lang];

    // Manifest first (links and listings are validated against it), then render.
    const manifest = { lang, docs: [...docs.values()].map((d) => ({
      path: d.path, title: d.meta.title, label: d.meta.label, description: d.meta.description,
      url: vpathToUrl(d.path, lang), updated: d.meta.updated, order: d.meta.order ?? 100,
      nav: d.meta.nav ?? false, status: d.meta.status, size: 0, ...(d.meta.aliases ? { aliases: d.meta.aliases } : {}),
    })), images: [...docs.values()].flatMap((d) => (d.meta.images ?? []).map((img) => {
      const r = rendered.get(imageKey(img));
      return {
        path: dirOf(d.path) + imageName(img), doc: d.path, src: img.src, mono: r.mono, alt: img.alt,
        width: r.width, height: r.height, monoWidth: r.monoWidth, monoHeight: r.monoHeight, size: r.size, ascii: r.ascii,
        ...(img.concept ? { concept: true } : {}),
      };
    })) };
    const dupes = manifest.images.map((i) => i.path).filter((p, i, a) => a.indexOf(p) !== i || manifest.docs.some((d) => d.path === p));
    if (dupes.length) throw new Error(`image paths clash: ${dupes.join(', ')} (set a different name)`);
    const vfs = new Vfs(manifest);
    const corpus = [];
    for (const d of docs.values()) {
      const { html, text, figures } = renderMarkdown(d.body, { vpath: d.path, lang, vfs, strings });
      d.html = html;
      d.text = text;
      d.figures = figures;
      vfs.get(d.path).size = Buffer.byteLength(text, 'utf8');
      corpus.push({ path: d.path, url: vpathToUrl(d.path, lang), title: d.meta.title, updated: d.meta.updated, text });
    }
    writeFileSync(join(outDir, 'assets', `vfs.${lang}.json`), JSON.stringify(manifest));
    writeFileSync(join(outDir, 'assets', `corpus.${lang}.json`), JSON.stringify({ lang, docs: corpus }));
    const catalogue = buildCatalogue(lang, docs.values(), manifest);
    catalogues.push(catalogue);
    writeFileSync(join(outDir, 'assets', `stage.${lang}.json`), JSON.stringify(catalogue));

    const site = { lang, strings, vfs };
    for (const d of docs.values()) {
      const url = vpathToUrl(d.path, lang);
      const html = renderPage(site, d).replaceAll('{{ASSET_VERSION}}', version);
      const target = join(outDir, url, 'index.html');
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, html);
      pages.push(url);
      if (lang === DEFAULT_LANG) sitemap.push(d);
    }
  }

  checkSameIds(catalogues);

  // sitemap.xml: every document with its language alternates, then the /flow/ product site.
  const alt = (path) => LANGS.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE_ORIGIN}${vpathToUrl(path, l)}"/>`).join('');
  const urls = sitemap.flatMap((d) => LANGS.map((l) =>
    `  <url><loc>${SITE_ORIGIN}${vpathToUrl(d.path, l)}</loc><lastmod>${d.meta.updated}</lastmod>${alt(d.path)}</url>`));
  const flow = readFileSync(join(here, 'sitemap-flow.txt'), 'utf8').split('\n')
    .filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
      const [path, freq, prio] = l.trim().split(/\s+/);
      return `  <url><loc>${SITE_ORIGIN}${path}</loc><changefreq>${freq}</changefreq><priority>${prio}</priority></url>`;
    });
  writeFileSync(join(outDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${[...urls, ...flow].join('\n')}
</urlset>
`);

  const redirects = JSON.parse(readFileSync(join(root, 'tools', 'redirects.json'), 'utf8'));
  writeFileSync(join(outDir, '404.html'),
    renderNotFound({ redirects, strings: content.langs, version }));

  log(`site: ${pages.length} pages (${LANGS.join(', ')}) → ${outDir}`);
  return { pages, outDir };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildSite().catch((err) => { console.error(`site build failed: ${err.message}`); process.exit(1); });
}
