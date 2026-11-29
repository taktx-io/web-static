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

## Open points for Eric

1. CV, Enexis: start month, and whether Rabobank ended the month before. Role is Business Process
   Automation engineer (Flowable, TypeScript), per Eric.
2. CV, detail level for recent assignments: may internal system names and figures appear publicly
   (Rabobank's ~30 % time-to-market, Alliander's Grid Contingency Manager / Autonomous Grid Manager /
   GaaS, Politie's AVR, NS's Donna, KvK's HRIP, RIGD-LOXIA's railCloud)?
3. CV, conflicting dates: NS is "February 2018 – present" in the 2026 CV while Google starts June 2020
   (old site: 2018–2020); Vitatron is 1997–2000 in the 2026 CV but 1997–1999 plus ICT Automatisering
   1999–2001 in the 2019 CV; the old site mentions "Koninklijke Landmacht", the CVs list C2SC (which
   worked for the Army).
4. vroemmm: the website URL, and whether it is developed with agents under human direction.
5. Insights: Medium articles can be fetched from the public profile; LinkedIn posts need an export from
   Eric (LinkedIn is not readable without a login).
6. Mistral model and spending limits (proposal comes with phase 5).
7. DNS cutover date.
8. Status and links of the other products (Flow realised, GOESB realised, Babbl prototype with waitlist,
   Terra Formata by invitation).
9. Factual review of the new expertise and engineering texts.
