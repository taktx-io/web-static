# Implementation plan — TaktX Phosphor Workstation

Status: **approved for phase 1 on 2026-11-29.** Deviations found during the work are marked *(changed)*.
Inputs: `phosphor-workstation.md` (the brief, authoritative), `phosphor-workstation-prompt.md` (repository and process),
`reference/taktx-terminal.html` (visual reference, looked at in Chromium at 1440×900 and 390×844).

## 1. Main technical choices

| Choice | Decision | Why |
|---|---|---|
| Site generator | Keep and extend the dependency-free Node build in `site/` (`site/build.mjs` → a small set of modules under `site/build/`). No framework. | The site is ~25 documents × 2 languages. A static generator of a few hundred lines covers routes, metadata, sitemap, VFS and corpus. Astro/Eleventy would add a toolchain for no capability we lack. ADR 0001. |
| Content format | Markdown with a small front-matter block, one tree per language: `site/content/nl/…`, `site/content/en/…`. | Readable diffs, Eric can edit it, maps 1:1 to the virtual file system. |
| Build-time dependencies | `marked` (Markdown → HTML) and `yaml` (front matter) as devDependencies, `esbuild` (already present transitively via Angular) declared explicitly to bundle the browser code. | Hand-writing a Markdown parser is not a good use of the budget; these are small, build-time only, and nothing of them ships to the browser except bundled own code. |
| Browser code | Plain modern JavaScript (ES modules, JSDoc types), bundled and minified by esbuild into one `terminal.js` (target < 40 kB gzip, excluding the VFS data). | No framework needed for a terminal; fast first render; the pre-rendered page is already complete without it. |
| Progressive enhancement | Every document is a real HTML page that reads fully without JS (header, nav as normal links, article, footer). The script upgrades it into the shell: prompt, cursor, CRT layer, client-side navigation via `history.pushState`. | Indexable, deep-linkable, no-JS fallback, one rendering of the content. |
| Font | IBM Plex Mono, self-hosted (already in `site/assets/fonts`, OFL). Add the 600 and 700 weights from the existing `@fontsource/ibm-plex-mono` devDependency. Stack: `"IBM Plex Mono", "SFMono-Regular", "Cascadia Code", "Fira Code", Consolas, "Liberation Mono", monospace`. | Already licensed and in the repo, good Dutch diacritics, clear 0/O and 1/l, four weights for hierarchy, identical metrics for prompt label, input, caret overlay and glow. The brief's system stack renders differently per OS (in this container it fell back to Liberation Mono), which breaks the caret overlay. |
| Logo | `tools/logo-variants.py` (Pillow) recolours only the chevron pixels of `src/assets/images/taktx-logo-transparent.png` (1503×630): hue-selected `#00CFFF` → `#79FFAA`, alpha and anti-aliasing preserved, geometry untouched. Output: dark (white + phosphor), light/print (dark letters + `#17663A`), mono black, mono white, plus 2× web sizes. Generated files are committed; the script is the reproducible recipe. | No vector source exists; the prompt forbids runtime SVG filters and redrawing. Ask Eric for a vector original. |
| Tests | Unit/integration: `node:test` (built into Node 22, no dependency) for parser, commands, VFS, router, build output, assistant service. E2E: `@playwright/test` pinned to **1.63.0** (matches the browser preinstalled here). Scripts: `npm run test:site`, `npm run test:e2e`, `npm run test:assistant`; `npm test` stays `ng test`. | Keeps the Angular tests untouched. |
| Hosting | One Hetzner CX23 (2 vCPU, 4 GB RAM, 40 GB disk, EU). Two containers: **Caddy** (TLS via ACME, static files, compression, headers, redirects, reverse proxy) and **assistant** (Node 22, `node:http`, no framework) on the same origin under `/api/assistant/`. ADR 0003. | Caddy gives automatic certificates and a short readable config. Load is tiny: static files plus a rate-limited proxy to Mistral; the box is idle most of the time. Note: some sources report CX23 had a price change in June 2026 and was temporarily not orderable; the runbook names CX33/CPX22 as fallbacks. Eric confirms location and plan. |
| Assistant provider | Provider adapter interface (`complete(messages, tools, signal) → async iterator of events`) with two implementations: `mistral` (hosted API, streaming + function calling) and `mock` (labelled, dev/tests only, refuses to start when `NODE_ENV=production`). Model chosen in phase 5 after reading Mistral's current docs; the candidate is a Mistral Small or Ministral model, decided on Dutch quality, tool calling and price. ADR 0004. | Swappable, no key in browser or repo. Without a key the endpoint reports `unavailable` and the prompt says so honestly. |
| Retrieval | BM25 over a build-generated `corpus.<lang>.json` (chunked public documents, each chunk with its canonical URL). No vector store. | The corpus is a few hundred chunks; BM25 is explainable and testable. Revisit only if the eval set shows misses. |

## 2. Module boundaries

```
site/
  content/{nl,en}/…          the single source of truth (Markdown + front matter)
  content/cv/public/…        sanitised, allowlisted CV data (YAML); no private source in the repo
  brand/tokens.css           design tokens (brief §3.2) + tokens.json for future carriers
  lib/                       (1) pure modules shared by build and browser (changed: was under build/)
    routes.mjs vfs.mjs links.mjs
  build/                     (1) content store + rendering
    content.mjs              load + validate the tree, front-matter schema, nl/en pairing
    markdown.mjs render.mjs notfound.mjs
  build.mjs                  pages, sitemap, vfs.<lang>.json, corpus.<lang>.json, CSS, JS
  web/
    engine/                  (2) terminal parser + engine — pure, no DOM
      tokenize.mjs parse.mjs paths.mjs vfs.mjs commands/*.mjs pipeline.mjs complete.mjs router.mjs
    ui/                      (3) shell UI: prompt, output, nav, history, client navigation, assistant transcript
    crt/                     (3) CRT renderer: scanlines, bloom, cursor, afterglow, power-on, reboot, image renderer
    main.mjs                 wiring; feature-detects and stays out of the way when anything fails
assistant/                   (4) server: http, rate/cost limits, retrieval, prompt assembly, providers/{mistral,mock}.mjs
deploy/                      Caddyfile, Dockerfiles, compose.yaml, .env.example
tools/                       logo-variants.py, compose-dist.mjs (kept), snapshot-docs.mjs (kept), redirects.json, serve.mjs
tests/                       unit (node:test) and e2e (Playwright)
```

Rules: `engine/` never touches the DOM or the network; `ui/` never parses commands itself; a click on a link and a typed command both call `router.run(input)`. The assistant service reads only `corpus.*.json` from the built site; it has no filesystem access beyond that file.

## 3. Content model

Front matter per document (validated at build; the build fails on unknown keys, missing pairs or broken internal links):

```yaml
id: expertise/software-architecture   # stable, language-independent; equals the virtual path without .md
title: Software Architecture           # <title>, h1, ls -l
label: Software-architectuur           # human label in navigation
description: …                         # meta description, OG, ls -l
order: 30                              # sort order in its directory
nav: true                              # appears in the left directory panel
status: realised | experiment | roadmap   # products and engineering examples only
updated: 2026-11-29                    # real date of last content change; shown by ls -l
images: [{ src, alt, caption, concept: false }]
links: [{ label, href }]               # external product sites, repos
```

- Virtual paths are identical in both languages (`expertise/software-architecture.md`), only content differs. The terminal shows paths; the navigation shows `label`.
- `help` and `man` pages are generated from the command registry, not written by hand.
- `ls -l` shows only real metadata: type, size in characters, `updated`, title. No fake owners or permissions.
- CV: `site/content/cv/public/profile.yaml`, `assignments/<id>.yaml`, `skills.yaml`, each field present in the schema's **allowlist**; the build renders `cv/README.md`, `cv/assignments/*.md`, `cv/skills.md` per language from it. A private source CV never enters the repo; when Eric supplies it, a documented manual step produces the public YAML, which he approves in review. Seeded only with what the current site already publishes (client, period, role of seven assignments; names of earlier clients), everything else marked "waiting for approved CV".
- Migration: product, consulting, about and "moved" texts come from `site/i18n/*.json`; homepage headline and intro from brief §4.1; the five expertise documents and `engineering.md` are new text written within the brief's constraints (no invented clients, numbers or results), flagged for Eric's review.
- Insights: an index page. No article is published in the repo; the brief's topics are not presented as articles. The index links Eric's existing Medium profile and says more follows. Eric decides which articles to import.

## 4. Route scheme

| Virtual path | NL URL | EN URL |
|---|---|---|
| `README.md` | `/` | `/en/` |
| `expertise/README.md` | `/expertise/` | `/en/expertise/` |
| `expertise/<slug>.md` | `/expertise/<slug>/` | `/en/expertise/<slug>/` |
| `engineering.md` | `/engineering/` | `/en/engineering/` |
| `products/<p>/README.md` | `/products/<p>/` | `/en/products/<p>/` |
| `insights/…`, `cv/…` | `/insights/…`, `/cv/…` | `/en/…` |
| `about.md`, `contact.md` | `/about/`, `/contact/` | `/en/about/` … |
| `help` | `/help/` | `/en/help/` |

- Each page has `<link rel=canonical>`, `hreflang` nl/en/x-default alternates, Open Graph, `<html lang>`; the language switch keeps the current document.
- **Old URLs.** Unchanged: `/flow/**` and its SPA fallback; `/pricing`, `/beta`, `/qr` → `/flow/`; `/features`, `/documentation`, `/decisions`, `/why-taktx`, `/case-studies/**`, `/terms`, `/cookies`, `/license`, `/blog` → `/flow/…`. **Changed:** `/about` and `/contact` are now real company pages, so they stop redirecting to `/flow/about`, `/flow/contact`. *(changed)* `/privacy` keeps redirecting to the existing Flow privacy page; a company privacy statement follows with the assistant in phase 5. These were the TaktX-era company pages, so the new pages are the right target; Eric confirms. Redirects are implemented twice from one list in `tools/redirects.json`: in `404.html` for GitHub Pages and as real 301s in the Caddyfile.
- Products live under `/products/<p>/` so `/products/flow/` (the TaktX document about Flow) never collides with `/flow/` (the Flow product site itself, untouched).
- English slugs in both languages so the terminal paths stay identical. Eric can decide on Dutch slugs later; it would be a mapping change in `routes.mjs` plus redirects.

## 5. Phases (as in the prompt), with what each delivers

1. **Content and shell** — content tree nl/en, build, tokens, full-viewport layout matching the prototype, click-through on desktop and mobile, no-JS fallback, language switch, metadata. `dist/pages/` keeps `/flow/`. Pages deploy on `main` untouched.
2. **Terminal engine** — parser, commands of brief §6, pipes, completion, history, `help`/`man`, client navigation with back/forward; node:test coverage per command.
3. **CRT renderer** — all effects behind `display` settings stored in `localStorage`, `prefers-reduced-motion` honoured, afterglow bounded (≤ 3 layers, ≥ 56 ms sampling, visible-text snapshot only, `inert`/`aria-hidden`).
4. **Products and images** — product documents, monochrome image renderer (canvas, luminance → 16 levels, ordered dither, ~400 px logical width, lazy, original kept) and `view --color`.
5. **Assistant and hosting** — `deploy/`, manual `workflow_dispatch` deploy workflow (build → GHCR images → SSH `docker compose pull && up -d`; secrets documented, not added), runbook, ADRs, assistant with mock + Mistral adapters, eval set.
6. **CV, verification, polish** — CV pages, the brief's checklist §8 items 1–11 in the browser at 1440, 1280 and 390 px widths, contrast, keyboard, screen reader spot checks, print styles, final report.

Each phase: screenshots compared with the prototype, short report, PR from `phosphor-workstation`, stop for review.

## 5a. Easter egg: Guru Meditation (added 2026-11-29, built in phase 3)

The Amiga's crash screen: the terminal screen goes empty except for the alert box at the top, with
the blinking frame, "Software Failure. Press left mouse button to continue." and a
"Guru Meditation #…" code. Click, Enter or Escape dismisses it; with `prefers-reduced-motion` or
`display effects off` the frame does not blink. It is a presentation layer: focusable, announced to
screen readers as an alert with a plain-language line, never trapping focus. Not listed in `help`,
not offered by completion, never on the home page.
*Changed 2026-11-30 (Eric):* phosphor green instead of authentic red, and an empty screen behind the
box. The site has no colour exceptions any more.

Triggers, agreed with Eric:
1. **Destructive commands**: `rm -rf /` and other `rm`, `sudo …`, `format`, `kill -9 1`, `shutdown`,
   `halt`, `mkfs`, `dd`, and the fork bomb `:(){ :|:& };:`. After dismissal a line explains that this is
   a read-only website terminal.
2. **Real crashes**: an unexpected internal error in the terminal script shows a Guru Meditation with a
   real error code (derived from the error) instead of failing silently; the page stays usable.
3. **Hidden command** `guru`.

## 6. Not built in the first pass

- ~~`mode 80x25` easter egg~~ — built on 2026-11-30 at Eric's request, together with a boot screen (see the report, "Additions after phase 4").
- Downloadable PDF CV — waits for the approved CV.
- Brand applications outside the site (brief §9) — only tokens and logo variants now.
- Vector store, embeddings, chat persistence on the server (chat state lives only in the browser tab).
- Sound, of any kind.
- Any change to `src/` (Angular Flow site), to DNS, to GitHub settings or secrets, or removal of the Pages workflow.
- Insights articles: none written or imported without Eric's approval.

## 7. Open points for Eric (will grow; final list in the report)

1. Approved CV (source file) for the full CV section.
2. Does a vector original of the logo exist?
3. May The Future Group logo be used? Until then: text link.
4. Mistral model and limits (proposal in ADR 0004 during phase 5).
5. Server: CX23 availability/price and location (Falkenstein, Nuremberg or Helsinki).
6. DNS cutover date.
7. Status and links per product (vroemmm has no public domain yet, so no link).
8. Town on the contact page: left out unless confirmed.
9. Which Insights articles (Medium) are published and approved for import.
10. OK that `/about` and `/contact` become company pages instead of redirecting to `/flow/…`?
11. English slugs in both languages, or Dutch slugs for the Dutch site?
12. Expertise and engineering texts are newly written within the brief's constraints; they need a factual review.
