# Implementation report — TaktX Phosphor Workstation

Hand-back report. The first section summarises the result, the verification against brief §8, how to
maintain the site, and the open points. The phase sections below it (newest first after phase 1) keep
the detail of what was built and tested in each phase.

## Wrap-up and preview (2026-12-02)

**Live:** https://preview.taktx.io on a Hetzner CX23 (Nuremberg), `SITE_MODE=preview-locked`: the
whole stack (site, `/flow/`, assistant on Mistral, voice on Voxtral) behind a password, `noindex` on
every response. `taktx.io` stays on GitHub Pages. Deployed by hand (runbook §3); the GitHub deploy
workflow is not set up (no secrets). Checked from outside: HTTPS with a Let's Encrypt certificate,
401 everywhere without the login, `X-Robots-Tag`, CSP; the assistant and voice checked by Eric.

**Added since the podium:** HDR and wide-colour green for the power beam and dot; `degauss`, `bang`
/ `klap` (in help; also a triple click on the bezel or a phone shake) with an occasional rolling
picture; CRT effects on by default in `mode 80x25` (its own settings, glass over the text screen); a
`[ sound on ]` button on the boot screen that boots again with sound; an old-PC fan and disk sound
that fades out; preview modes in the Caddy config (`deploy/modes/`, runbook §5a).

**Fixed during the deploy:** security headers were missing on error responses (404, the password
prompt); the assistant could not read its own files when copied from a Mac (Dockerfile and rsync
now set readable permissions). **Fixed in the assistant:** invented games (Pong, Snake, a
`list_directory` command) — Dutch word forms now match, the help page reaches the corpus one command
per line, and the prompt forbids naming commands or games outside the sources; voice limits no
longer trip after a few sentences (early transcriptions count as live text; defaults raised to 20 voice
requests and 8 questions per minute per visitor, `MONTHLY_BUDGET` stays the ceiling).

**Tests at wrap-up:** `npm run build` OK; 169 unit tests; evaluation set 42/42 with the mock and
39–40/42 against Mistral (misses vary per run: a language detection, a contact hint, a source
reference); end to end 151 passed on `dist/site` and 161 on `dist/pages` incl. `/flow/`.

**Still for Eric:**
- Copy the header fix to the server (`deploy/Caddyfile`, runbook §3), set a spending limit for the
  preview's Mistral key, take a Hetzner snapshot.
- Revoke the temporary Mistral key used for the tests in the build environment (it still worked on
  2026-12-02).
- The slogan ("Different tools. Same curiosity." → something like "Tools change. Curiosity stays."),
  with the external advisor; the English slogan stays on the Dutch site too.
- The open points below (CV review, insights import, factual review, DNS cutover date) still stand.
- Not verified here: the HDR beam on a real HDR screen, the boot and bang sounds by ear, barge-in
  echo on real speakers.

## Follow-up: positioning and voice (2026-11-30)

Brief: `docs/briefs/phosphor-workstation-followup.md`.

**Positioning (done, in both languages)**
- Home: "Different tools. Same curiosity.", two intro paragraphs from the brief, and three actions
  that run the same commands as the CLI: `ls products`, `ls expertise`, and `contact` as the primary
  action. All three are visible without scrolling at 1280×720 and 1440×900 (tested). Below them, "Or just
  ask a question:" with four example questions. The prompt placeholder reads "Command or question…".
- "Ask TaktX" is the first sidebar shortcut; it puts `ask ` at the prompt. Content pages end with
  contextual next steps (expertise, engineering, products, product, insights, CV, about), and the
  build fails if one does not resolve.
- Contact opens with "Een interessant vraagstuk, een goed idee of gewoon nieuwsgierig? Let's talk." and
  lists LinkedIn first. No availability, rate or slots are promised. Expertise adds "AI-native
  engineering. Architecture first."
- The games hint is gone from the footer (games stay in `help` and `games`). While a game runs there is no
  active location in the sidebar. The CRT button shows "CRT: on/off" with `aria-pressed`.
- Insights articles can carry `author`, `published` and `source` (the original article). They then get
  a byline and `og:type article` with `article:published_time`. There are no articles yet: none have been
  supplied, so none are invented.

**Voice (built on the TaktX side, off until Eric decides; ADR 0008)**
- **Inspection (read-only):**
  - `babbl-pilot` has a self-contained recogniser service: a WebSocket "wire v1" protocol with a Bearer key, running Parakeet TDT 0.6B v3.
  - It also has a Piper HTTP server, with only the Dutch voice `nl_NL-alex-medium`.
  - Turn detection and barge-in live in Babbl's brain and are tied to its sessions, so they are not reused.
- **Choice:**
  - TaktX runs its *own* instances of the recogniser and Piper, built from a read-only babbl-pilot checkout, with their own key, on an internal network (`deploy/compose.voice.yaml`).
  - The Node assistant is the only client. No Babbl deployment, staging environment or credential is used.
- **Flow:** push-to-talk.
  1. Click mic or type `voice on`; only then does the browser ask for the microphone.
  2. Click stop or press Enter to end the recording.
  3. The transcript appears at the prompt as `ask …`, so it can be corrected.
  4. Press Enter to send it. The answer streams as usual. Answers to spoken questions are read aloud unless muted; typed questions stay silent.
  5. Esc cancels. Leaving the page or hiding the tab stops the microphone, and only one tab speaks at a time.
- **Commands:** `voice`, `voice on`, `voice off`, `mute`, `unmute` (in help and man).
- **Fallback (the default):**
  - There is no mic button.
  - `voice` says "Voice is not available; type your question in the terminal."
  - If the microphone is refused, a calm message appears and the terminal keeps working.
- **Limits and privacy:**
  - Recordings are limited to 20 s, 6 per minute and 60 per day per visitor, 600 per day in total, and 2 at once.
  - Only the server's own answers are spoken (since level 2: inside `/ask`).
  - No audio or text is stored or logged.
  - There is a privacy section "Voice (when available)" in both languages.
  - The Permissions-Policy now allows `microphone=(self)`.
- **Not done:**
  - live partials (one request per utterance);
  - the hands-free mode with Babbl's turn detection;
  - English recognition and TTS;
  - "powered by Babbl" (only when it is live and verified).

**Tests:**
- 152 unit tests, including:
  - the recogniser client against a fake recogniser that speaks wire v1;
  - the endpoints (origin, length, language, rate, signed answers only);
  - the state machine;
  - audio conversion.
- 134 site-only browser tests, including voice:
  - the fallback;
  - push-to-talk with Chromium's fake microphone and stubbed endpoints;
  - cancel, Enter to stop, voice off, typed questions staying silent, and a refused microphone.
- Composed-site run (`npm run build`, `E2E_DIR=dist/pages`): 143 passed, 1 failed once (the navigation round trip on a busy machine). That test passed three times in a row on rerun.
- Eval: 40/40 with the mock.
- No real speech service was run in this environment: the models are not here and no server was created.

**Update — Mistral voice (2026-11-30):**
- `VOICE_PROVIDER=mistral` uses Voxtral speech-to-text and text-to-speech with the text assistant's key. It needs no extra services, supports Dutch and English, and counts towards `MONTHLY_BUDGET`.
- The privacy page now describes this option.
- Not verified here, because Mistral's docs and API are not reachable from this environment: the speech request format and the voice ids. Check them once with `assistant/src/voice/smoke.mjs` and a real key.
- Tests: 156 unit tests and 134 site-only browser tests pass; the composed site passes 144 of 144.
- Babbl itself uses its own recogniser (with Mistral Voxtral as fallback STT) and Piper; ElevenLabs is a second voice on staging. Babbl uses no Mistral TTS.

**Update — level 2 (2026-11-30):** answers to spoken questions are spoken while they stream, with Lotte (nl) and Oliver (en), and the text appears in step with the voice. In a real browser with the real Mistral model, first sound came 2.0–2.4 s after Enter. Spoken questions get short, conversational answers. Tests: 163 unit tests and 136 site-only browser tests pass. Details: `docs/briefs/voxtral-conversational-ai.md` §8.

**Update — hands-free (2026-11-30):** voice is now a conversation with no Enter and no confirm step. A 0.8 s pause ends a turn, the answer is spoken and then the terminal listens again. Measured end to end without stubs: first sound 3.2–4.9 s after you stop talking. "TaktX" is pronounced "taktiks". Details: `docs/briefs/voxtral-conversational-ai.md` §9.

**Update — live transcription (2026-11-30):** your words appear in the prompt while you speak. The final transcription starts at the first pause and has a backup request for slow cases. Measured: the question is asked 0.75–1.0 s after you stop talking, and the answer starts after 2.9–3.5 s. Details: `docs/briefs/voxtral-conversational-ai.md` §10.

**Update — podium, step 1 (2026-11-30, on the advisory agent's recommendation):** a question, typed or spoken, now gets the top of the output pane and its answer the space below. The transcript above stays (scrollback, copy, search). On a small screen a long answer is followed down. Open for Eric: the decluttering steps 2–5 (one prompt row, one-line nav, no Shortcuts box, simpler frame). They partly reverse choices in the original brief.

**Update — barge-in (2026-11-30):** talking over a spoken answer interrupts it, and your words become the next question. This was verified with real voices in a browser; whether it copes with echo through real speakers still needs checking on your devices. `mistral-small` stays the model for spoken answers: the smaller models were barely faster and drop the source references. Details: `docs/briefs/voxtral-conversational-ai.md` §11.

**Update — the podium (2026-11-30, Eric's concept `taktx-podium.html`):**
- The header now has a choice between **Assistent** and **Verkennen**.
- **Assistent:** one item at a time on the stage, without the menu. The item is the page that was opened, the output of a command, or a question with its answer. The question is the heading; the answer, typed or spoken, is below it, with the documents it is about as rows (the real title and description, from the catalogue, never from the model). "Vorige" steps back; the "Gesprek" panel lists the questions of this tab.
- **Verkennen:** the full transcript and the menu, as before.
- The home page opens in Assistent. A deep link opens in Verkennen. The choice is kept in the tab.
- Never in `mode 80x25`, and without JavaScript there are no modes.
- Decisions: Eric agreed that answer rows come from the cited documents and on the start mode per entry. Not yet answered (defaults taken): the scrollback stays in Verkennen, and the buttons keep the terminal style rather than the concept's filled buttons. Decluttering, on Eric's go (also 2026-11-30):
- the prompt row has no "Command" label;
- the Enter button appears only on touch screens;
- the ↑↓ history hint appears only while typing and when there is history;
- ♪ appears only while an answer is spoken, or while muted;
- the menu has one line per item, with the file name only on the current item;
- the Shortcuts box is gone; the placeholder now reads "Commando of vraag… (help)";
- the frame has no "taktx:~" label and no hint.

**Eric to decide (voice):**
1. Where the speech services run. The CX23's capacity for Parakeet is unmeasured. Options: measure it there, use a larger server, or use a separate speech server.
2. Whether spoken answers are wanted, and at which pace.
3. English support. This needs a guard around the Dutch-only post-processing in babbl-pilot, which is a change in that repository, and an English voice.
4. Parakeet CC-BY-4.0 attribution when live.
5. A TaktX-only `VOICE_RECOGNISER_KEY`.

The privacy text describes TaktX's own speech service. Change it first if the speech runs anywhere else.

## Summary and hand-back (phase 6, 2026-11-30)

### What was built

taktx.io as a working, read-only terminal ("Phosphor Workstation"), on branch `phosphor-workstation`:

- **Content** (`site/content/<lang>/`, NL and EN, identical trees): home, expertise (5), engineering,
  products (Flow, Babbl, vroemmm, GOESB, Terra Formata), insights, about, CV with education, contact,
  help, privacy. One source for pages, the terminal's file system, search, and the assistant's corpus.
- **Pages:** pre-rendered per document and language, real URLs, metadata, canonical/alternate links,
  sitemap, readable without JavaScript, print styles.
- **Terminal:** parser, commands, pipes, completion, history, `help`/`man`, `less`, `view`, clicks and
  typing on one code path, back/forward, type-anywhere.
- **CRT renderer:** scanlines, glow, block cursor, afterglow, boot screen, power-on, `reboot`,
  `display` settings, reduced motion; `mode 80x25` as a bare 80×25 terminal with ASCII-art images.
- **Product images** in phosphor green, rendered at build time, with the colour view.
- **TaktX Assistant** (Mistral adapter + labelled mock), grounded in the public corpus, streaming,
  stop, sources, validated suggestions, guardrails, evaluation set.
- **Hosting** for one Hetzner server (Caddy + assistant), manual deploy workflow, runbook.
- **Extras on request:** games (`play shatter`, `play touchdown`, with sound), Guru Meditation and
  intrusion easter eggs, honeypots, The Future Group logo (monochrome) on the About page.

### Verification against brief §8 (items 1–11)

Checked in a real browser (Chromium via Playwright) at desktop 1440×900, laptop 1280×720, narrow mobile
360×740 and mobile with the keyboard open (simulated: 360×420 with the prompt focused), plus 200% zoom
(640×400). Screenshots: `docs/briefs/screenshots/phase-6/` (and earlier phase folders).

| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | Only the output scrolls; prompt and navigation stay reachable, also with long content and zoom | Pass | Measured at all sizes above: page scroll 0, prompt in view; `a11y.spec` (200% zoom), `shell.spec`; screenshot `long-output-desktop.png` |
| 2 | Original logo, green chevrons, TUI frames and labels | Pass (visual) | Screenshots of each phase; logo variants from the original PNG (ADR 0003) |
| 3 | Fine horizontal scanlines, sharp text with subtle bloom, monospace and green everywhere | Pass (visual) | `phase-3/scanlines-2x.png`; one font family (IBM Plex Mono), glyph widths measured in text mode |
| 4 | Cursor blinks without focus, no fade-in, correct caret position on typing, selecting, history, completion, Enter | Pass | `crt.spec` (cursor tests) |
| 5 | Afterglow on screen change, scroll and typed/erased text; bounded; reduced motion | Pass | `crt.spec` (afterglow ≤ 3 layers, cleaned up; reduced motion) |
| 6 | Power-on once per session, `reboot` off/on, no flicker | Pass | `crt.spec` (boot screen + power-on once per session, reboot) |
| 7 | Commands, paths, completion, pipes, errors, browser navigation, clickable equivalents; no real server commands | Pass | `terminal.spec`, unit tests for parser, router, engine, commands; "no command can reach outside the catalogue" |
| 8 | Product images in monochrome and original colour; product sites unchanged | Pass | `images.spec`; `/flow/` tests on the composed build |
| 9 | Grounded AI with public knowledge and CV, streaming, stop, recovery on backend error | Partly | Everything verified with the labelled mock (`assistant.spec`, evaluation set of 9 routing cases and 40 questions, including the CV assignments, earlier work, education and private data, for routing, retrieval and actions). **Not verified with the real model**: no Mistral key yet, and Mistral is blocked from the build environment. |
| 10 | WCAG AA, keyboard, screen reader, reduced motion, text zoom, reflow, focus, responsive, print | Pass, except a real screen reader | axe-core WCAG 2.2 A/AA: 0 violations on 10 pages with JS and effects on, 11 without JS, and in dynamic states (output, assistant answer, pager, viewer) (`a11y.spec`); contrast of all tokens incl. scanlines (`tokens.test`); reflow at 320 px; 200% zoom; keyboard path with visible focus; print to PDF. **Not done:** a session with an actual screen reader (NVDA/VoiceOver) and real phones, Firefox and Safari. |
| 11 | SEO and deep links, no-JS fallback, NL/EN, redirects, privacy/security, tests, build | Pass | `shell.spec`, `nojs.spec`, `flow.spec`; redirects on Pages (404.html) and in Caddy (stack run); CSP, headers, honeypot; unit + e2e suites; `npm run build` with `/flow/` intact |

Fixed during this verification: the CV page's output area was not reachable by keyboard (now a labelled,
focusable region); product images printed as dark slabs (now inverted to dark lines on white);
external link addresses are printed; on phones the prompt label now drops `visitor@taktx:` and shortens
long paths so there is room to type; the axe checks run with CSP bypassed only for the checker, since the
production CSP correctly blocks injected scripts.

### Test totals

- `npm run test:site`: 139 unit tests.
- `npm run test:e2e`: 116 browser tests on desktop and mobile (site only, with the mock assistant).
- `E2E_DIR=dist/pages`: 125 on the composed site with `/flow/`.
- Against the Docker stack (Caddy with the production config and CSP, assistant container): 123 + the
  accessibility suite, all passing.
- Not run: the Angular karma tests (`src/` is unchanged).

### Files and routes that changed

- New: `site/content/`, `site/lib/`, `site/build/`, `site/web/`, `site/brand/`, `assistant/`, `deploy/`,
  `tools/` (redirects, serve, caddy-config, local-stack, logo-variants), `tests/`, `docs/adr/`,
  `docs/runbook-hosting.md`, `.github/workflows/deploy-hetzner.yml`, `playwright.config.mjs`, `CLAUDE.md`.
- Replaced: the old `site/template.html`, `site/i18n/*.json` and `site/site.css` (content migrated).
- Unchanged: `src/` (the Flow site), `.github/workflows/deploy.yml` (GitHub Pages).
- Routes: Dutch at `/`, English at `/en/`, one directory URL per document (e.g. `/products/flow/`,
  `/en/cv/education/`); `/about/`, `/contact/` and `/privacy/` are now company pages; `/flow/**`
  unchanged; old URLs redirect as before (`tools/redirects.json`).

### How to maintain it

- **Content:** edit `site/content/nl/…` and `site/content/en/…` together (same paths). Internal links
  are virtual paths (`[Flow](/products/flow/README.md)`); the build fails on broken links, unknown
  front matter or differing trees. `npm run build:site` takes under a second; check with
  `npm run serve -- dist/site 8080`. Product images: add `{ src, alt }` to a document's `images`.
- **CV:** `site/content/<lang>/cv/README.md` (overview, expertise, assignment table),
  `cv/<client>.md` (one per recent assignment), `cv/earlier.md`, `cv/education.md`. Only data Eric
  approved; never birth date, home town, phone or private e-mail; defence work in one general line;
  client work generic (no internal system names or client figures). The source CVs never go into the
  repository. The build test fails if known private data appears in the output.
- **Assistant:** knows exactly what the build publishes (`assets/corpus.<lang>.json`), so content changes
  reach it on the next deploy. Configuration and limits: `/opt/taktx/.env` on the server
  (`deploy/.env.example`); model choice and guardrails: ADR 0007; evaluation: `npm run eval:assistant`.
- **Hosting:** `docs/runbook-hosting.md` (setup, deploy, verify, DNS cutover, rollback, logs, backups,
  certificates, updates).
- **Project rules** for future work: `CLAUDE.md`.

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
  strings in the output (private data, checked by hash and pattern; "since 1995"; the TFG logo), and WCAG AA contrast of every text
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

1. **CV review.** The CV pages are now built from the 2026 CV (supplied again on 2026-11-30, not
   committed): overview with expertise, one page per recent assignment (`cv/<client>.md`), earlier
   assignments (`cv/earlier.md`) and education with certifications and courses. Please check:
   - the generic wording of the recent assignments (no internal system or team names, no figures; the
     Rabobank result is described as "shortens the lead time" without the percentage);
   - the one-line domains of the earlier assignments, especially the defence lines ("sensor data fusion
     and distributed systems", "software for an experimentation and demonstration centre", "architecture
     of a data-link training facility", "interoperable, real-time information services") and "software
     for the rail sector" for RIGD-LOXIA;
   - ICT Automatisering (2000–2001, from your earlier answer): the role is not in the 2026 CV, so it shows
     "–"; NS is shown as Feb 2018 – 2020 as agreed (the CV still says "present");
   - TaktX as "founder and developer, Jan 2025 – now" in the assignment table;
   - Enexis: only "business process automation, Flowable, TypeScript" so far; a short description of the
     assignment can be added when you want.
2. **Mistral:** confirm model (`mistral-small-latest`) and price on mistral.ai; a separate API key; a
   spending limit in the Mistral console; confirm the defaults (monthly ceiling 5; 8 questions per
   minute and 100 per day per visitor; 1,000 per day site-wide); optionally request zero data retention.
   Then run `npm run eval:assistant` against the real model.
3. **Server:** done for the preview (CX23, preview.taktx.io, 2026-12-02). For deploys from GitHub:
   add the four deploy secrets and a protected `production` environment.
4. **DNS cutover date**; verify on a temporary hostname first; retire GitHub Pages afterwards.
5. **Insights:** the LinkedIn archive export (and approval of which Medium and LinkedIn articles to
   publish) for the Insights import. Medium could not be fetched from the build environment.
6. **Product status and links:** Flow realised, GOESB realised (goesb.com), Babbl prototype with
   waitlist (babbl.family), vroemmm in App Store review (vroemmm.com), Terra Formata by invitation (no
   link). The product websites could not be checked from the build environment.
7. **Factual review** of the new texts: the expertise documents, engineering, the products' "problem"
   paragraphs, about, privacy (especially Mistral's retention wording).
8. **Decided, for the record:** no vector logo exists (PNG variants stay); The Future Group logo may
   be used (shown monochrome on About); the contact page shows "Nederland" only, no town.
9. **Game high scores:** local per browser now; a global leaderboard only if wanted (needs plausibility
   checks, name filtering and a privacy line).
10. **Accessibility:** a check with a real screen reader and on real phones, Firefox and Safari.
