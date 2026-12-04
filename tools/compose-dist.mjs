#!/usr/bin/env node
// Composes the deployable site in dist/pages/:
//   /            the static company site (dist/site)
//   /flow/       the Angular product site (dist/flow/browser)
//   /404.html    from the site build: old-URL redirects and the SPA fallback under /flow/
// Run after `build:site` and `build:flow`.

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const site = join(root, 'dist', 'site');
const flow = join(root, 'dist', 'flow', 'browser');
const out = join(root, 'dist', 'pages');

for (const dir of [site, flow]) {
  if (!existsSync(dir)) {
    console.error(`compose-dist: missing ${dir} — run build:site and build:flow first`);
    process.exit(1);
  }
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(site, out, { recursive: true });
cpSync(flow, join(out, 'flow'), { recursive: true });
writeFileSync(join(out, '.nojekyll'), '');

// 404.html comes from the site build (site/build/notfound.mjs): old-URL redirects from
// tools/redirects.json and the GitHub Pages SPA fallback for /flow/ deep links.

console.log(`compose-dist: ${out}`);
