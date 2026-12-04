# ADR 0001 — Keep a small static build, no site framework

Status: accepted (phase 1) · Date: 2026-11-29

## Context

The Phosphor Workstation needs a real URL per document and language, pages that read without JavaScript,
and one content source that also feeds the terminal's virtual file system, the search index and the
assistant corpus. The repository already builds the company home with a dependency-free Node script
(`site/build.mjs`) next to the Angular Flow site under `/flow/`.

## Decision

Extend the existing Node build instead of adopting Astro, Eleventy or Angular SSR for the company site.

- Content is Markdown with front matter in `site/content/<lang>/`. Build-time devDependencies only:
  `marked` (Markdown), `yaml` (front matter), `esbuild` (bundles the browser script; pinned to the
  version Angular already uses).
- The build writes plain files: one `index.html` per document and language, `vfs.<lang>.json`,
  `corpus.<lang>.json`, `sitemap.xml`, `404.html`, one stylesheet and one script.
- The browser code is plain ES modules (`site/lib`, `site/web`) with no framework. The pages are
  complete without it; it only enhances them.

## Consequences

- About 40 pages build in well under a second; nothing of the build tooling ships to the browser.
- The output is static files, so GitHub Pages today and the Caddy server later serve it the same way.
- We own a few hundred lines of build code (content validation, link checking, templates) and test it
  in `tests/unit/build.test.mjs`. If the site ever grows to hundreds of documents with complex layouts,
  revisit this.
