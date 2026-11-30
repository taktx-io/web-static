# Implementation report — TaktX Phosphor Workstation

Living report, one section per phase. The final version (after phase 6) will add the maintenance guide for
content, CV and the assistant.

## Phase 1 — content and shell

Status: **done, waiting for review.** Branch `phosphor-workstation`. Production (GitHub Pages on `main`)
is untouched.

### What was built

- **Content model** (`site/content/{nl,en}/`): 19 Markdown documents per language with validated front
  matter, the tree from brief §4 (README, `expertise/` with five documents, `engineering.md`,
  `products/` with five product directories, `insights/`, `about.md`, `cv/`, `contact.md`, `help`).
  Interface strings in `_site.yaml`. See ADR 0002.
- **Migrated content**: product texts, the Flow quickstart, the "looking for the BPMN platform?" notice,
  the about text, recent assignments and earlier clients come from the old `site/i18n/*.json`. The home
  headline and intro are brief §4.1. The five expertise documents and `engineering.md` are new text
  written inside the brief's limits: no invented clients, numbers, results, team or prices. They need
  Eric's factual review.
- **Static build** (`site/build.mjs`, `site/build/`, `site/lib/`): one pre-rendered page per document and
  language (38 pages), `vfs.<lang>.json` for the terminal, `corpus.<lang>.json` for search and the
  assistant, `sitemap.xml` with hreflang alternates plus the `/flow/` URLs, and `404.html` with the
  old-URL redirects from `tools/redirects.json`. The build fails on broken internal links, unknown
  front-matter fields, raw HTML in content, or trees that differ between languages. ADR 0001.
- **Design tokens** (`site/brand/tokens.css`, `tokens.json`): the brief's §3.2 table, unchanged.
- **Brand assets**: logo variants dark / light / black / white at 1503, 480 and 240 px and a 1200×630
  Open Graph image, recoloured from the original PNG; chevrons exactly `#79FFAA` (checked pixel by pixel).
  IBM Plex Mono 400–700, self-hosted. ADR 0003.
- **Shell** (`site/web/shell.css`, `site/web/main.mjs`): logo header with language switch and Contact,
  one framed workspace with panel titles in the frame line, directory navigation with readable labels
  plus file names, shortcuts, output panel, "Command" prompt with path, Enter button and status line,
  footer. Full viewport with only the output scrolling. Breakpoints at 1000 and 700 px, low-height rules,
  a compact sidebar below 820 px height, a horizontally scrolling tab bar on mobile, and print styles.
- **No-JS fallback**: without JavaScript the same HTML flows as a normal page, the prompt is hidden, and
  every navigation item, listing row and command tile is a plain link.
- **Phase-1 prompt**: `cat`, `less`, `ls`, `cd`, `tree`, `whoami`, `contact`, `help` navigate to the right
  page; anything else gets an honest "not available in this preview yet" in the status line. The real
  parser and engine come in phase 2.
- **Metadata**: per page `<title>`, description, canonical, `hreflang` nl/en/x-default, Open Graph and
  `lang`. The language switch keeps the current document.
- **Tooling**: `tools/serve.mjs` (preview with GitHub Pages behaviour), `npm run test:site`,
  `npm run test:e2e`, `npm run logo`. `CLAUDE.md`, ADRs 0001–0003, README updated.

### Routes

| Before | After |
|---|---|
| `/`, `/en/` (one long page each) | `/`, `/en/` plus 18 document URLs per language, e.g. `/expertise/software-architecture/`, `/en/products/flow/` |
| `/about`, `/contact` → `/flow/about`, `/flow/contact` | company pages `/about/`, `/contact/` (Flow's own pages remain at `/flow/about`, `/flow/contact`) |
| other old engine URLs → `/flow/…` | unchanged |
| `/flow/**` | unchanged; `src/` not modified |

Removed: `site/template.html`, `site/i18n/*.json`, `site/site.css`, `site/public/sitemap.xml` (now generated).
`tools/compose-dist.mjs` no longer writes `404.html`; the site build does.

### How it was tested

- `npm run test:site`: 46 unit tests (node:test) for route mapping and path resolution (including `..`
  past the root), the VFS, command → document mapping, the build output (metadata on every page, every
  internal link and asset exists, sitemap, 404 redirects, corpus), content validation, no forbidden
  strings in the output ("Huissen", "since 1995", the TFG logo), and WCAG AA contrast of every text
  token on every dark background and of `#17663A` on white. All pass.
- `npm run test:e2e`: Playwright on desktop (1440×900) and mobile (Pixel 7) against `dist/site`:
  outer page does not scroll while the output does, prompt and logo stay in view, every navigation entry
  with `aria-current`, listing rows, language switch, metadata, the phase-1 prompt, deep links and 404,
  mobile tab bar without horizontal page overflow, old-URL redirects, and the no-JS fallback.
  21 pass, the rest are mobile-only or full-site-only skips.
- `npm run build` (site + Angular + compose) produces `dist/pages/`; then
  `E2E_DIR=dist/pages npx playwright test`: 29 pass, including `/flow/` loading the Angular app, a
  `/flow/documentation` deep link surviving the 404 fallback, `/features` → `/flow/features`,
  `/pricing` → `/flow/`, and `/about` + `/contact` as company pages.
- Fixed along the way: the 404 fallback looped forever when `/flow/` itself was missing; it now stops
  after one bounce.
- **Looked at** in Chromium at 1440×900, 1280×720, 390×844, 844×390 (landscape) and 640×360
  (≈ 200 % zoom on a laptop), with and without JavaScript, compared with the prototype. Screenshots are
  in `docs/briefs/screenshots/phase-1/`. Keyboard: the first Tab reaches the skip link, then logo,
  language switch and Contact, all with a visible focus outline.

### Not verified yet / not done in phase 1

- `npm test` (Angular karma tests) was not run; `src/` is unchanged.
- No real screen-reader pass yet (phase 6). No test on a physical phone with the virtual keyboard
  (phase 2/6 adds `visualViewport` handling).
- Scanlines, bloom, block cursor, afterglow and power-on are deliberately absent: they are the CRT
  renderer of phase 3, so the shell looks flatter than the prototype for now.
- Product images are shown in full colour, height-capped. The monochrome renderer and `view --color`
  are phase 4.
- The "Ask TaktX a question" entry on the home page is left out until the assistant exists (phase 5);
  the brief wants it shown only when it works.
- Clicking navigates by full page load. Client-side navigation with history, and the "click = same code
  path as the command", come with the router in phase 2.

### Differences from the prototype, on purpose

- Home text, navigation tree, routing and logo technique follow the brief and prompt, not the prototype.
- Sidebar items show the readable label first and the file name small underneath (prototype: file name
  first). The brief asks for labels that non-technical visitors understand.
- The panel title is `taktx:~` rather than `~/taktx`, so the terminal's home directory `~` is the site
  root everywhere (prompt, panel, paths).
- Headline letter-spacing is less tight (−0.045 em instead of −0.075 em) because IBM Plex Mono is wider
  than the system fonts the prototype was tuned on.

## Phase 5 — assistant and hosting (2026-11-30)

### What was built

- **TaktX Assistant service** (`assistant/`, Node 22, no dependencies): `POST /api/assistant/ask`
  streams server-sent events (sources, text, suggestions, done/error); `GET /api/assistant/health`.
  Retrieval is BM25 over the build's public corpus. Provider adapter with **Mistral**
  (`mistral-small-latest`, streaming, function calling, `safe_prompt`) and a clearly labelled **mock**
  (development and tests only; says so in its first line and in the transcript). Without a key the
  terminal says honestly that the assistant is not available. ADR 0007.
- **In the terminal:** a plain question or `ask <question>` (taken verbatim, so quotes and `?` work)
  goes to the assistant only after Enter; the status line says so beforehand. The answer streams under
  the label `taktx.ai` in batches without pulling the reader away; `[stop]`, Esc or Ctrl+C cancel;
  cited sources become links; suggestions (open a document, list a directory, contact) are checked
  against the public catalogue and run as ordinary commands. Follow-ups continue the conversation (this
  tab only, signed answers); `ask --new` starts over. Deterministic commands never call the server.
- **Guardrails** (Eric's request): rule-based refusal of obvious attacks without a model call, with a
  tongue-in-cheek "intrusion" scene that ends honestly and invites contact; output guard that stops
  leaks; HMAC-signed history; same-origin check; JSON only; Unicode normalisation; per-visitor,
  site-wide per-minute and per-day limits; concurrency, size, token and time limits; monthly spending
  ceiling with a warning at 80%; read-only non-root container. Details in ADR 0007.
- **Honeypots:** `ls -a` at home shows a decoy `.env`; `cat .env` reveals joke values and an
  invitation. On the server, scanner paths (`/.env`, `/wp-admin`, `/.git/…`, `/phpmyadmin`, …) get a
  static "Nice try" text. Nothing is collected.
- **Evaluation set** (`assistant/eval/questions.json`, 9 routing + 23 questions): expertise, Flow,
  Babbl, GOESB, vroemmm, CV assignments, The Future Group, language switch, source references, missing
  facts (rate, availability), private data, refused actions, prompt injection. With the mock it checks
  routing, retrieval and allowed actions (all pass, also in the unit tests); answer content needs a key.
- **Hosting** (ADR 0006, `docs/runbook-hosting.md`): Caddy + assistant in Docker Compose on one Hetzner
  server; static site; `/flow/` SPA fallback; old-URL 301s and a strict CSP (hashes of the inline
  scripts) generated from the build; www → apex; cache headers; HSTS and other security headers;
  minimal access log (masked address, no query strings or headers, 7 days); releases with a `current`
  link and rollback; manual deploy workflow `deploy-hetzner.yml` (needs secrets Eric adds); cutover
  checklist. The Pages workflow is untouched.
- **Privacy statement** (`/privacy/`, both languages; was a redirect to Flow's privacy page) and a
  footer link. The `/flow/privacy` page is unchanged and linked.
- **Shell:** `play` and `games` are listed in `help` with a man page; a small games hint sits in the
  footer outside the frame (desktop). The Guru Meditation is phosphor green on an empty screen.

### How it was tested

- Unit tests: 138 (`npm run test:site`), including the assistant (retrieval, actions, limits, budget,
  stream parser with tool calls in pieces, endpoint codes, cancel), the guardrails (attacks refused,
  ordinary questions allowed, leaks stopped before they are sent, forged history ignored, cross-site
  refused), the honeypot, and the evaluation set with the mock.
- Browser tests: 104 site-only (with the mock assistant); **116 against the Docker stack** (Caddy with
  the real Caddyfile and CSP, the assistant container, `/flow/` included). Assistant tests cover
  streaming, sources, no AI call for commands, stop, follow-up and `ask --new`, suggestions, the
  "not available" state and the intrusion scene.
- Stack checks with curl: all routes, `/flow/` deep links, 301s, 404 page, honeypot, headers, gzip.
- `caddy validate` on the Caddyfile.

### Not done / not verified

- The real Mistral API was not called: no key yet, and Mistral's hosts are blocked from this
  environment. Model facts come from Mistral's pages as seen through web search; Eric should confirm
  price and model on mistral.ai. Answer quality is untested until then (`npm run eval:assistant`).
- The deploy workflow has not run (no server, no secrets: by design). TLS issuance was not tested
  locally (the local stack uses plain HTTP).
- Game high scores are local to each browser; a global leaderboard is not built (open point).

## Additions after phase 4 (2026-11-30)

- **Errors in phosphor green.** The error colour token was a pale orange-red; it is now the bright
  phosphor green. The Guru Meditation is the only red on the site (rule added to CLAUDE.md).
- **`\rm` and friends.** `\rm`, `'rm'`, `/bin/rm`, `command rm` and `env sudo …` are recognised as the
  commands a shell would run, so they get the Guru Meditation like `rm` itself.
- **Boot screen** (`site/web/crt/boot.mjs`): a short BIOS-style screen, about 2 s, before the power-on, on
  the first visit of a session and on `reboot`: header, a memory count to 640K, device checks, "Booting
  from fixed disk 0". The text is a pastiche: no real BIOS vendor is imitated. Any key, click or tap
  skips it, and that key does not reach the prompt. Not shown with reduced motion, with effects or
  persistence off, without JavaScript, or in print. The page is in the DOM underneath all along and the
  overlay is aria-hidden. A tiny inline script sets `html.boot` before first paint so the page does not
  flash first, with a 5 s fail-safe.
- **`mode 80x25` / `mode auto`** (`site/web/crt/textmode.mjs`, `tty.mjs`, `ttyformat.mjs`; documented in
  `help` and `man mode`): a bare, real terminal of 80 columns by 25 rows, font as large as the window
  allows (Eric's choice: "fully hardcore"). No header, menu or footer: pages print as text wrapped at 80
  columns (headings upper case and underlined, listings and tables in fixed columns), images as ASCII
  art generated at build time (`asciiArt` in `phosphor-image.mjs`, stored in `vfs.<lang>.json`), the
  prompt follows the last line with a block cursor, Tab completions print under it, `less` pages by rows
  with a reverse-video status line on row 25, and the Guru appears on the text screen. Commands, files
  and links in the text stay clickable. The real page stays in the DOM, invisible, so screen readers,
  focus, typing, IME and paste work as before; the text screen is aria-hidden. Below a readable size
  (9 px) the command refuses, and an active mode pauses until the window is large enough again (phones
  in landscape fit). Kept per browser.
  Layout in text mode: two-column lists size their left column to the longest name in the group, with
  the title on its own line and the description under it; the help manual prints as a man page (term,
  then an indented description and one example per line); long command output such as `ls -l` wraps
  under its last column instead of mid-word; ASCII art has no empty rows above or below. Checked by
  printing every page in both languages: no line longer than 80 characters.
- **Shatter** (`site/web/games/`, hidden commands `play` and `games`): an original vector shooter in the
  terminal screen. A ship with rotation, thrust and inertia breaks drifting monoliths into services and
  services into functions (λ); a legacy mainframe crawls across now and then and fires back (three hits);
  the hyperspace jump is a "rollout restart" that ends in CrashLoopBackOff one time in eight. Score,
  "decoupled" count, waves, an extra life every 10 000 points, best score in localStorage. Phosphor
  vector lines with glow and afterglow following the display settings; works in `mode 80x25` too.
  Keyboard (arrows/WASD, space, H, P, Esc) and touch buttons on phones, including ✕ to quit. Pauses
  when the tab or window loses focus; with reduced motion `play` explains why it does not start. The
  game is a separate chunk (15 KB, 6 KB gzipped), downloaded only on `play` (esbuild code splitting).
  Logic is pure and covered by unit tests (`tests/unit/shatter.test.mjs`), the integration by
  `tests/e2e/game.spec.mjs`.
- **Touchdown** (`play touchdown`): an original lander game. Steer a craft down to one of three pads
  (×2 wide, ×3, ×5 narrow) on a jagged vector landscape, against gravity and with limited fuel; from
  level 3 there is wind. A landing scores multiplier × (50 + fuel/10) ("DEPLOYED"); too fast, tilted
  or off a pad is "DEPLOYMENT FAILED". Each level adds gravity and wind and narrows the pads. Instruments
  for altitude, horizontal and vertical speed turn green within landing limits. The world is 600 units
  high and scaled to the screen, so the physics are the same everywhere.
- **Shared game shell and sound** (`arcade.mjs`, `sfx.mjs`): both games use one shell. Sound effects are
  synthesised with the Web Audio API (no files): shots, explosions by size, engine noise while thrusting,
  the mainframe's hum, landing chime, crash, low-fuel beeps. Sound starts only after the player's own
  key press or tap; M or ♪ toggles it, kept per browser. Quick taps are latched until a frame has seen
  them. `play` alone lists the games. Each game is about 8–9 KB gzipped including the shared chunk.
- **Type anywhere:** printable keys and Backspace go to the prompt wherever focus is.
- **Tests:** e2e fixture `tests/e2e/fixtures.mjs` starts ordinary tests as already booted; new tests for
  the boot screen (once per session, skip by key, none with reduced motion), the slower reboot, and
  `mode` (80×25 grid, lines ≤ 80 characters, prompt and cursor, clicks, ASCII art, focus after a click,
  `less` paging, refused on a phone, kept across reload). Unit 99, e2e 79 site-only (157/158 over two
  repeats; the one failure is the known rare mobile back/forward flake, 20/20 on rerun), 89 on the
  composed site.

## Phase 4 — product documents and images

Status: **done, waiting for review.** Screenshots in `docs/briefs/screenshots/phase-4/`.

### What was built

- **Product documents** (both languages), structured per brief §4.4: proposition, problem, what it does,
  status, engineering, images and links. Facts come only from public material in this repository (the
  old company site and the Flow site's own pages) and Eric's confirmations. New in content: Flow's
  feature list (BPMN 2.0, native DMN/DRG, per-worker Kafka topics, namespace multi-tenancy, any
  Kafka-compatible broker, the open-source Community Console) and roadmap note, all from the Flow site;
  a short "problem" paragraph per product, written from the existing propositions; vroemmm's problem
  mentions the Dutch blue and yellow plates. These are framing, not new claims, but need Eric's review.
- **Phosphor image renderer** (`site/build/phosphor-image.mjs`, ADR 0005): build-time conversion to
  16-level phosphor green with ordered dithering at 360 px (portraits ~120), auto-inversion of light UI
  screenshots, 4-bit indexed PNGs of 4–20 kB, shown at 2× pixel-crisp. Originals untouched.
- **Images**: Babbl (concept, labelled), GOESB leaderboard, Terra Formata, vroemmm, and three real Flow
  screenshots reused from the Flow site (Community Console instance monitor and process list, a DMN
  decision table). The roadmap console screenshots (ops dashboard, RBAC) are left out.
- **`view <image> [--color]`** and images as files in the virtual file system; clicking an image runs
  `view … --color`. The viewer is a native modal `<dialog>` with a colour toggle (`aria-pressed`), close
  button, Escape, focus return, and the alt text as caption. Without JavaScript the image links to the
  original; print uses the original.
- External product sites: untouched (`src/` unchanged; nothing is linked differently).

### How it was tested

- Unit: 95 tests. New: the renderer (palette of 16 green-dominant levels, render widths, only palette
  colours, dithering of in-between tones, determinism, auto-inversion and override, transparency, the
  indexed PNG decodes to the same pixels and is small, real images decode), the build (every image has a
  phosphor file, links its original, sits in the VFS, reserves its aspect ratio), and the engine (images in
  `ls`/`ls -l`/`find`/`tree`, `view` with `--color`/`--colour`, refusals for text commands and bad options).
- E2E: 5 new scenarios: rendering and attributes on the page, click → modal viewer → toggle → Escape →
  transcript line, `ls`/`cat`/`find` on images with clickable results, no-JS link to the original, and the
  Flow originals served by the composed site. 72 pass site-only, 82 on `dist/pages`; 3 repeated runs
  216/216.
- Looked at: Flow, Babbl and vroemmm pages on desktop and mobile, the viewer in both modes.

### Not done / to check

- The product sites themselves could not be checked online: this environment's network policy blocks
  them (proxy 403). Status and claims follow the repository and Eric's answers.
- Insights articles (Medium/LinkedIn) are still waiting for the LinkedIn archive.

## Phase 3 — CRT renderer

Status: **done, waiting for review.** Screenshots in `docs/briefs/screenshots/phase-3/`.

### What was built (`site/web/crt/`)

- **Settings** (`settings.mjs`): `effects` (master), `scanlines`, `glow`, `cursor`, `persistence`, stored per
  browser (localStorage; defaults when unavailable) and applied as classes on `<html>`, so every effect
  is plain CSS that disappears completely when off. `prefers-reduced-motion` switches off everything that
  moves (cursor blink and glow, afterglow, power-on, reboot animation, Guru blink) whatever is stored.
  Controlled by `display`, `display <setting> on|off`, and a visible **CRT** switch in the header
  (`aria-pressed`), so no keyboard is needed.
- **Scanlines and bloom**: the brief's values: 2 px horizontal lines on the screen and the prompt, the
  dark overlay at .33 (.24 on mobile), `0 0 .85px #b5ffcc35, 0 0 3px #79ffaa0d` bloom, stronger on the
  headline accent, a faint edge vignette. No blur on reading text, no moving scan bar.
- **Block cursor** (`cursor.mjs`): drawn in an aria-hidden overlay over the real `<input>`; follows the
  caret through typing, deleting, arrow keys, history, completion and horizontal scroll; blinks also
  without focus (on immediately, then fades, 1.05 s); hides while text is selected so the selection
  shows; the native caret returns when effects are off or motion is reduced. Typed characters glow
  .45 s, erased ones leave a .55 s trace, and on Enter the command lingers at its old position.
- **Afterglow** (`afterglow.mjs`): on a screen change the old image decays at its old position (.6 s from
  .34); on scroll a trail (.5 s from .24) sampled at most every 56 ms. Bounded: only the text of visible
  blocks (max 160) is redrawn, no images, links, ids or focusable elements; layers are `inert`,
  aria-hidden and click-through; at most three exist; each removes itself; nothing runs when idle.
- **Power-on** (`power.mjs`): once per session, .58 s, a line opening from the middle. Built as a mask
  over the page, so the page is clickable from the first moment (the first version clipped the page and
  swallowed early clicks; caught by a test and fixed).
- **`reboot`**: the picture collapses to a line, shrinks to a glowing dot, goes black, and powers on
  (≈1.5 s); underneath, the screen, working directory and session history are reset and the home page is
  shown. Display settings stay. With reduced motion it resets immediately.
- **Guru Meditation** (plan §5a): authentic red on black with the blinking frame and a
  `#XXXXXXXX.XXXXXXXX` code. Triggered by destructive commands (`rm`, `sudo`, `shutdown`, `kill -9`,
  `mkfs`, `dd`, the fork bomb, …), by real failures in the terminal (the terminal keeps working and says
  so), and by the hidden `guru` command. Announced as an alert, focused while shown, closed with click,
  Enter, Space or Escape, focus back to the prompt. Not in `help`, `man` or completion.

### How it was tested

- Unit: 85 tests. New: `display` (show, set, invalid input), `reboot`, the Guru triggers and the
  hidden command, completion not offering `guru`, and contrast: all essential text stays WCAG AA on the
  screen with scanlines on (worst case of the tinted and the darkened rows), Guru red on black 5.4:1.
- E2E (desktop + mobile): 11 new scenarios: scanlines only horizontal and no blur on text; cursor
  position, blink without focus, hidden on selection, transparent native caret; typing/erasing glow and
  cleanup; afterglow inert, bounded and click-through, gone after ~1 s; scroll trail never more than 3
  layers; power-on once per session; reboot timing (0.9–3 s) and reset; `display effects off` persists
  across reload and removes everything; header switch; Guru on `sudo rm -rf /` (role, colour, focus,
  Enter) and on a simulated real failure; reduced motion. 64 per run; four repeated full runs: 256/256.
- `npm run build` + `E2E_DIR=dist/pages`: 72 pass, `/flow/` intact.
- Looked at in Chromium, including frames captured mid-animation (power-on, afterglow, reboot) and the
  scanlines at 2× pixel density (no moiré visible).

### Not done / not verified

- No `brightness` setting: lowering brightness would push text below AA; the four switches cover the rest.
- Not checked on real phones, other browsers (Firefox, Safari) or high-refresh/low-end hardware; the
  effects use only CSS animations and event-driven sampling, but this needs a real-device pass in phase 6.
- `mode 80x25` was built later (see "Additions after phase 4").

## Phase 2 — terminal engine

Status: **done, waiting for review.**

### What was built

- **Engine** (`site/web/engine/`, pure and DOM-free; ADR 0004):
  - `parse.mjs`: whitespace, `'…'` and `"…"` quoting, backslash escapes, `|` with at most three stages,
    300-character limit. `;`, `&`, `&&`, `||`, `>`, `<`, backticks, `$` and `$( )` are refused with
    "not supported", never interpreted. Option parsing with combined flags (`-la`), valued options
    (`-n 5`, `-n5`, `-name x`), `--color`, `--`; unknown options are errors.
  - `commands.mjs`: `ls [-l] [-a]`, `cd`, `pwd`, `cat`, `less`, `grep [-i]`, `tree`, `find -name`,
    `head`/`tail [-n]`, `wc [-l|-w|-c]`, `whoami`, `history`, `clear`, `help`, `man`, `contact`.
    `view`, `display` and `reboot` exist and say they come in a later phase; `ask` and natural-language
    questions answer honestly that the assistant is not available yet. `ls -l` shows only real metadata
    (type, size of the plain text, content date, title). Every output path is a link.
  - `router.mjs`: known command → local; sentence-like → assistant; otherwise "command not found".
    `git status`, `rm -rf /`, `sudo …` are "not found", never questions.
  - `complete.mjs`: commands, options, paths relative to the working directory (case-insensitive
    fallback), `man` topics including product names, after pipes and mid-line.
  - `messages.mjs`: all messages in Dutch and English, following the site language.
- **UI** (`site/web/ui/terminal.mjs`): one `run()` for typing and clicking; documents fetched from
  their pre-rendered page and swapped in with `pushState`; title, canonical, alternates, language switch
  and sidebar state follow; back/forward and reload work. History with ↑/↓ (session only), Tab completion
  (Tab on an empty prompt still moves focus, so there is no focus trap), Escape clears or closes, the
  `less` pager (q/Esc close, space/b page, j/k/g/G), and a queue so commands typed while a document
  loads run in order. Modified clicks (ctrl/cmd/shift, middle) are left to the browser for new tabs.
  On mobile the workstation follows `visualViewport`, so the prompt stays above the virtual keyboard.
- **Build**: command tiles resolve through the same engine (`links.mjs` removed); the help page has a
  generated command reference with options and examples, readable without JavaScript.
- **Content**: vroemmm, Babbl and Terra Formata are presented as built entirely with agentic AI under
  human direction (product pages, AI-native development page, engineering page).

### How it was tested

- `npm run test:site`: 76 unit tests, of which 32 are new for the engine: tokenizer and parser
  (quotes, escapes, refused shell syntax, limits), option parsing, the router, every command including
  its errors, pipes, completion, Dutch messages, and that no command reaches outside the catalogue
  (`/etc/passwd`, `../../..`, `package.json`).
- `npm run test:e2e`: 12 new terminal scenarios on desktop and mobile: `cd`/`cat` with URL, prompt,
  title and canonical updates; output with clickable paths; pipes and errors; click = command with the
  command in `history`; modified clicks not intercepted; back/forward/reload; arrow-key history; Tab
  completion; `less` with q and Escape; `clear`, `man`, `help`; no request to `/api` for commands or
  questions; Dutch messages. 42 pass per run.
- Full build + `E2E_DIR=dist/pages`: 51 pass, `/flow/` intact.
- Repeated the e2e suite four times (≈ 200 tests each): one failure, once, in the back/forward test on
  mobile, not reproducible in 60 targeted repeats. Fixed along the way: a real race when a second command
  was typed while a document was still loading (commands are now queued), and Escape closing the pager
  from anywhere.
- Looked at in Chromium on desktop and Pixel 7: transcript, `less`, help page, mobile `ls -l` and `tree`.

### Not done yet

- The block cursor, glow on typed characters, afterglow, power-on and `reboot` are phase 3.
- `mode 80x25` was built later (see "Additions after phase 4").
- The assistant behind `ask` and questions is phase 5.

## Decisions taken (2026-11-29)

| Point | Decision |
|---|---|
| CV source | Eric supplied his current CV (Feb 2026) and a 2017/2019 CV with earlier assignments, outside the repo. Only approved fields will be published; birth date, town, phone and private e-mail never. |
| Earlier assignments | Published for completeness and as assistant knowledge, low on the CV page. |
| Defence assignments | General only: organisation, role, period and a one-line domain description. No system names, sites or programmes. |
| Education and training | HBO degree, Java certifications, process certifications (Prince2, Scrum Master, ITIL, ASL) and courses may be published. |
| The Future Group logo | Allowed; shown monochrome. |
| Vector logo | None exists; the recoloured PNG variants stay. |
| `/about`, `/contact` | Company pages. |
| URL slugs | English in both languages. |
| Babbl image | Concept render; labelled as such (done). |
| vroemmm | Submitted for App Store review, website live (status updated). |
| Contact location | "Nederland" only. |
| Medium | No profile link (removed); all Medium and LinkedIn posts to be imported as Insights pages. |
| Server location | A German Hetzner location (Falkenstein or Nuremberg). |
| vroemmm website | https://www.vroemmm.com, linked from the product page (done). "Developed with agents" stays; the brief lists vroemmm as AI-native development evidence. |
| Enexis / Rabobank | Enexis from March 2026, Business Process Automation engineer (Flowable, TypeScript); Rabobank January 2025 – February 2026 (CV table updated). |
| Assignment detail | Generic: no internal system or programme names, and no client figures (so the ~30 % time-to-market figure stays out too). |
| Dates | NS February 2018 – 2020, ended before Google (June 2020). Vitatron 1997–2000, ICT Automatisering 2000–2001. |
| LinkedIn posts | Eric sends an archive export. |

## Open points for Eric

**Added in phase 5:**
- Confirm the Mistral model (`mistral-small-latest`) and price on mistral.ai, create a separate API key,
  set a spending limit in the Mistral console, and confirm the defaults: monthly ceiling 5, 4 questions
  per minute / 40 per day per visitor, 1,000 per day site-wide. Optionally request zero data retention.
- Order the server (CX23, or CX33/CPX22 if unavailable; Falkenstein or Nuremberg), follow the runbook,
  add the four deploy secrets and the protected `production` environment in GitHub.
- DNS: a temporary hostname for verification, then the cutover date; afterwards retire GitHub Pages.
- Review the privacy statement (`/privacy/`), especially the Mistral retention wording.
- Global game high scores: wanted? (see the summary in the conversation).


1. LinkedIn archive export for the Insights import.
2. Mistral model and spending limits (proposal comes with phase 5).
3. DNS cutover date.
4. Status and links of the other products (Flow realised, GOESB realised, Babbl prototype with waitlist,
   Terra Formata by invitation).
5. Factual review of the new expertise and engineering texts.
