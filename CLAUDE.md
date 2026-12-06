# CLAUDE.md — taktx.io

Two sites, one static deployment:

- `/` and `/en/`: the TaktX company site, the **Phosphor Workstation** (a read-only terminal UI).
  Source in `site/`. Brief: `docs/briefs/phosphor-workstation.md`; plan and decisions in
  `docs/briefs/phosphor-workstation-plan.md` and `docs/adr/`.
- `/flow/`: the TaktX Flow product site, Angular 19, source in `src/`. **Do not restyle or restructure
  it.** Its routes and the redirects for old URLs must keep working.

## Commands

```bash
npm ci
npm run build:site     # company site only → dist/site (fast, < 1 s)
npm run build          # site + Angular /flow + compose → dist/pages (what gets deployed)
npm run serve -- dist/site 8080   # local preview that behaves like GitHub Pages (404.html, dir index)
npm run test:site      # unit tests (node:test): routes, VFS, build output, tokens contrast
npm run test:e2e       # builds dist/site, Playwright end-to-end tests (incl. axe-core accessibility, print; Eric's stage scenario in acceptance.spec.mjs)
E2E_DIR=dist/pages npx playwright test   # e2e against the full composed site, incl. /flow/
E2E_CPU_THROTTLE=4 npx playwright test --repeat-each=5   # hunt timing races: the browser's CPU slowed down 4x
npm test               # the Angular unit tests (karma), unchanged
npm run assistant:dev  # assistant service on :8787 with the labelled MOCK provider (needs dist/site)
ASSISTANT_URL=http://localhost:8787 npm run serve -- dist/site 8080   # site + assistant, like production
npm run eval:assistant # evaluation set; answer checks need ASSISTANT_PROVIDER=mistral + MISTRAL_API_KEY
tools/local-stack.sh up   # the production stack (Caddy + assistant) in Docker on :8080, after npm run build
tools/deploy.sh           # Eric, from his own machine: build, test, upload, switch, smoke test, auto-rollback (--rollback, --dry-run)
E2E_BASE_URL=http://localhost:8080 E2E_DIR=dist/pages npx playwright test   # e2e against that stack
npm run logo           # regenerate logo variants (needs Python + Pillow)
node tools/hdr-assets.mjs   # regenerate the HDR (BT.2020/PQ) beam and dot PNGs in site/assets/crt/
```

Playwright is pinned to the browser version installed in the dev container (`@playwright/test` 1.63.0).
The e2e run starts the assistant with the MOCK provider next to the static server (playwright.config.mjs).

## Assistant and hosting (phase 5)

| Path | Module |
|---|---|
| `assistant/src/` | TaktX Assistant service (Node 22, no dependencies): `server.mjs` (entry), `app.mjs` (endpoint, SSE), `config.mjs` (env only), `knowledge.mjs` + `retrieve.mjs` (public corpus, BM25), `entities.mjs` (a product, client or Eric's view named in the question puts that document's passages first; the topic is sent back and kept in the tab for follow-ups), `prompt.mjs` (facts unlabelled; view, proposal and expectation labelled), `stage.mjs` (ADR 0010: the items offered per question, the default scene `meta.scene`, and `STAGE:` cue lines taken out of the answer, validated and sent as `cue {op, id, part?, at}` events; a follow-up keeps the stage the browser sends (`stage`) when it is about the same subject: `meta.carried`), `actions.mjs` (the three allowed suggestions; a tool name the model writes as text becomes that suggestion, `createToolLineFilter`), `guard.mjs` (input screening, output guard, signed history), `limits.mjs` (rate limits, monthly budget), `providers/mistral.mjs`, `providers/mock.mjs`. |
| `assistant/src/voice/` | Optional voice (ADR 0008): `recogniser.mjs` (wire v1 client for the Babbl recogniser), `tts.mjs` (Piper), `mistral.mjs` (Voxtral STT/TTS), `smoke.mjs` (one real round trip), `pipeline.mjs` (answers spoken sentence by sentence while they stream, inside `/ask`), `routes.mjs` (`/api/assistant/voice`, `/transcribe`; off by default). |
| `assistant/eval/` | Evaluation set (brief §7.4) and runner. |
| `site/web/ui/voice.mjs`, `voice-core.mjs` | Push-to-talk and spoken answers, the text revealed in step with the voice; one state machine and the reveal logic in `voice-core.mjs` (unit-tested). `voice`, `voice on/off`, `mute`, `unmute`. |
| `site/web/ui/stage.mjs` | The podium (Eric's concept): Assistent shows one item of `#output` at a time (no menu; Vorige, Gesprek panel), Verkennen the full transcript with the menu. Home opens in Assistent, deep links in Verkennen; never in `mode 80x25` or without JS. |
| `site/web/ui/assistant.mjs` | Browser client: fetch + SSE, cancel, tab-only conversation (signed answers). |
| `site/web/ui/scene.mjs`, `scene-core.mjs` | The stage beside an answer (ADR 0010): catalogue items only (`assets/stage.<lang>.json`), the server's default scene at once, each cue when the visible text (typed or spoken) reaches its position; a stopped answer drops the rest; at most 3 items and one focus (logic in `scene-core.mjs`, unit-tested). Beside the text on a wide podium, a sticky strip above it otherwise; a follow-up continues the same composition, an interrupted answer leaves the stage as it was; not in `mode 80x25`; kept with the answer in the tab and shown again from the Gesprek panel. |
| `assistant/src/match.mjs`, `site/web/ui/extract.mjs` | Assignment match (ADR 0009): `match` / `opdracht` opens a form; a file is read in the browser (.txt, .md, .docx, .pdf via pdf.js, pinned); `POST /api/assistant/match` returns a verdict (strong / partial / weak), a requirements table (must/wish × shown/related/verify/no; a must outside the portfolio is weak; sources searched per requirement line, a name-only pre-check in the prompt, server floors under `no` and `shown` with one corrected retry; years counted from the dated public pages, `datedWork`, `yearsCheck`, `floorYears`; optional `MATCH_MODEL`) and a grounded answer, with its own limits; a printable profile for the assignment is put together in the browser from public pages; nothing stored or logged. |
| `deploy/` | `Caddyfile`, `modes/` (`SITE_MODE` production / preview / preview-locked: noindex, robots, optional password; runbook §5a), `compose.yaml`, `compose.local.yaml`, `compose.voice.yaml` (optional speech services), `.env.example`. Runbook: `docs/runbook-hosting.md`. ADRs 0006, 0007. |
| `tools/caddy-config.mjs` | Generates `dist/caddy/site.caddy`: old-URL 301s and the CSP with inline-script hashes (`npm run build:caddy`, part of `npm run build`). |
| `.github/workflows/deploy-hetzner.yml` | Manual deploy to the server (workflow_dispatch only). |

## Layout of `site/`

| Path | Module |
|---|---|
| `content/<lang>/**.md` | **The single source of truth.** One tree per language, identical paths. `_site.yaml` holds interface strings. |
| `lib/` | Pure modules shared by build and browser: `routes.mjs` (virtual path ⇄ URL), `vfs.mjs` (virtual file system), `figures.mjs` (validate and draw `diagram` / `chart` figures as inline SVG with a data table). |
| `build/` | Content store and rendering: `content.mjs` (load + validate), `markdown.mjs`, `render.mjs` (page template), `notfound.mjs`, `phosphor-image.mjs` + `images.mjs` (product images → phosphor PNGs, ADR 0005), `catalogue.mjs` (the stage catalogue: products, experience, quotes, figures). |
| `build.mjs` | Build entry: pages, `assets/vfs.<lang>.json`, `assets/corpus.<lang>.json`, `assets/stage.<lang>.json` (stage catalogue, same ids in both languages), sitemap, 404, CSS, JS. |
| `brand/` | Design tokens (`tokens.css`, `tokens.json`). |
| `web/engine/` | Terminal engine, pure and DOM-free: `parse.mjs` (tokenizer, pipes, options), `commands.mjs` (registry + all commands, also feeds help/man and the help page), `router.mjs` (command vs question vs not found), `engine.mjs` (runs a line), `complete.mjs` (tab completion), `messages.mjs` (NL/EN). The build uses the same engine to resolve command tiles. |
| `web/ui/` | `terminal.mjs`: one `run()` for typed commands and clicks, document swap + `pushState`, history keys, completion, `less` pager, mobile viewport. |
| `web/crt/` | CRT renderer, a switchable presentation layer: `settings.mjs` (display settings → classes on `<html>`, reduced motion; `mode 80x25` has its own set, all on by default), `cursor.mjs` (block cursor, typing glow), `afterglow.mjs` (bounded persistence on change/scroll), `interference.mjs` (now and then a short disturbance: sync slip, static, a brightness dip, a rolling band; never while the visitor is active, `display interference off`, off with reduced motion), `power.mjs` (power-on, reboot, `degauss`, `bang`: a jolt, now and then a rolling picture; also a triple click on the bezel or a phone shake), `boot.mjs` (BIOS-style boot screen, once per session and on reboot, skippable), `textmode.mjs` + `tty.mjs` + `ttyformat.mjs` (`mode 80x25`: a bare 80×25 terminal drawn over the invisible real page; output formatted as 80-column text, images as ASCII art from the build), `guru.mjs` (easter egg), `crt.css`. Talks to the terminal only through `terminal:*` DOM events. |
| `web/games/` | Easter-egg games (hidden `play <game>`, `games`): `shatter-core.mjs` / `touchdown-core.mjs` (pure logic, unit-tested), `shatter.mjs` / `touchdown.mjs` (drawing), `arcade.mjs` (shared shell: canvas, keys, touch, pause, title/over screens, best score), `sfx.mjs` (Web Audio synthesis, no audio files), `rng.mjs`. Separate chunks (`assets/chunks/`), loaded only on `play`. Original games, not clones of existing titles. |
| `web/` | `shell.css` (layout), `fonts.css`, `main.mjs` (entry). |
| `assets/` | Fonts, images, `brand/` logo variants (generated by `tools/logo-variants.py`). |
| `public/` | Root files: `CNAME`, `robots.txt`, `favicon.png`. |
| `sitemap-flow.txt` | The `/flow/` URLs added to `sitemap.xml`. |

`tools/redirects.json` is the one list of old URLs (used by `404.html` now, by the Caddy config later).

## Content rules

- Internal links are written as virtual paths: `[Flow](/products/flow/README.md)`. The build turns them
  into URLs per language and fails on broken links, unknown front-matter fields, or trees that differ
  between languages.
- Fenced blocks `commands`, `routes`, `status` render clickable terminal rows; `partner` renders an
  allowlisted partner logo (monochrome). `diagram` and `chart` blocks hold YAML (see `lib/figures.mjs`):
  every figure needs a caption and a source link, charts only measured numbers. Raw HTML in content is refused by the build (see `build/markdown.mjs`).
- Never invent facts about Eric, clients, products or dates. Missing facts go on the open-points list in
  `docs/briefs/phosphor-workstation-report.md`.
- The site speaks as TaktX, not in the first person. No age or years of experience on the home page,
  no career timeline, no animated hero illustration.
- CV data: only what Eric has approved for publication. Private source material never enters the repo.
- The Future Group: Eric confirmed the logo may be used (2026-11-29); show it monochrome, never as co-branding.
- vroemmm: submitted for App Store review; website https://www.vroemmm.com.
  Terra Formata has no public domain: no external link.
- No link to the Medium profile; published Medium/LinkedIn articles are imported as Insights pages.
- Naming (Eric, 2026-12-04): TaktX is the company; the BPMN product is **TaktX Flow** or **Flow**, its parts
  **Flow Engine** and **Flow Community Console**. Never call the product "TaktX", on this site or in `/flow/`
  (pages and `src/assets/docs/`); "TaktX" stays where the company is meant (logo, copyright, legal "we").
- `aliases: [...]` in front matter names a document for the assistant (products, clients, `principles.md`):
  a question that names one gets that document first. Names of three letters or fewer match only as written.
- `quotes: [...]` in front matter offers sentences to the stage as Eric's view; each must appear word for
  word in the page, or the build fails.
- Concept images (e.g. Babbl) carry `concept: true` and a visible "concept image" caption.
- Product images: add `{ src, alt }` (optional `name`, `concept`, `invert`) to a document's `images`;
  `src` is under `/assets/` or `/flow/assets/` (Flow's own files, read from `src/assets`, never copied).
  The build renders the phosphor version; originals are never changed. Only real, public images;
  roadmap screenshots stay out unless labelled.
- CV: never publish birth date, home town, phone or private e-mail. Defence assignments get a general
  one-line description only (no system names, sites or programmes). Client assignments stay generic:
  no internal system or programme names and no client figures. The source CVs are never committed.

## Design rules

- Tokens in `site/brand/tokens.css` are the brief's values; `tests/unit/tokens.test.mjs` checks WCAG AA.
- One monospace family everywhere (IBM Plex Mono, self-hosted). No external fonts, scripts or analytics.
- On light backgrounds green text is `#17663A` or darker; never light green on light.
- Errors are phosphor green like everything else, never orange or red. The Guru Meditation easter egg too: an empty screen with only the green alert box (plan §5a; changed from red on 2026-11-30).
- Without JavaScript the page must read as a normal document with working links.

## Assistant rules

- The provider key, model and limits only ever come from server-side environment variables; never in
  the browser, the repository, a prompt or a log. `ASSISTANT_PROVIDER=mock` is for development and
  tests only and must label itself; never use it in production.
- The assistant only knows the public corpus the build publishes. Do not add private sources.
- Voice (ADR 0008) reuses Babbl components as TaktX's own instances with their own key; never call a
  Babbl deployment or use Babbl credentials, and no "powered by Babbl" until it is live and verified.
- The model only names stage items by id (ADR 0010); what an item shows comes from the catalogue, never from the model.
- Keep the guardrails of ADR 0007 intact (screening, output guard, signed history, validated actions,
  limits, same-origin, plain-text rendering, CSP). New site actions need validation against the public
  catalogue on server and client.
- Logs contain no questions, answers, addresses or headers. If processing or retention changes,
  update `privacy.md` (both languages) and the runbook.
- Inline scripts in the company site's HTML are allowed by hash in the CSP: after changing one, run
  `npm run build` (which regenerates `dist/caddy/site.caddy`).

## Process rules

- Work on branch `phosphor-workstation`; never push to `main` (every push to `main` deploys to production
  via GitHub Pages). Never trigger deploy workflows.
- Do not create servers, change DNS, add repository secrets, trigger the Hetzner deploy workflow or remove the Pages workflow.
- Before a pull request: `npm run build` must produce a working `dist/pages/` with `/flow/` intact, and
  `npm run test:site` and the e2e tests (both modes) must pass.
- Expensive-to-reverse decisions get a short ADR in `docs/adr/`.
