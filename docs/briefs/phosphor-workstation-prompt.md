# Claude Code prompt: TaktX Phosphor Workstation

Paste everything below the line into Claude Code, started in a clone of `taktx-io/web-static`.
Before you start, put these two files in the repo:

- `docs/briefs/phosphor-workstation.md`: the implementation brief ("Implementatiebrief — TaktX Phosphor Workstation").
- `docs/briefs/reference/taktx-terminal.html`: the latest HTML prototype. It is the visual reference.

---

You are implementing the new taktx.io company site, the "Phosphor Workstation": a working, read-only terminal interface for Eric Hendriks' engineering studio TaktX. You own the design, architecture, implementation and verification.

## Read first

1. `docs/briefs/phosphor-workstation.md` is the specification. Read it completely before doing anything else. It is in Dutch and it is authoritative on positioning, information architecture, visual direction, terminal semantics, the AI assistant and the definition of done. This prompt does not repeat it; it tells you how to carry it out in this repository.
2. `docs/briefs/reference/taktx-terminal.html` is the visual reference. Open it in a browser and look at it before you design anything. The section "How to use the prototype" below says what to take from it and what to ignore.
3. `README.md`, `site/`, `tools/` and `.github/workflows/deploy.yml`, so you know how the site is built and deployed today.

If this prompt and the brief disagree, this prompt wins on repository facts and process, and the brief wins on everything else.

## How to use the prototype

The prototype shows the agreed look and feel. Match it visually; do not copy its code or its text.

Take from it:

- The overall layout: logo header, one framed workspace with the directory on the left and the output on the right, panel titles that interrupt the frame line, the "Command" label on the prompt, the status line and the footer.
- The final visual values. Its stylesheet is a stack of later rules overriding earlier ones, so read the result in the browser, not the first rule you find. The last blocks ("Fine CRT phosphor", "Monochrome Phosphor", "TUI box-drawing") are the agreed state and match the token table in the brief.
- The working behaviours as a starting point: the block cursor that follows the caret, the glow on typed and erased characters, the afterglow on page change and scroll, and the once-per-session power-on.
- The responsive behaviour at the 1000px and 700px breakpoints and the low-height rules.

Do not take from it:

- **The home page text.** It opens with "30+ jaar engineering", "Sinds 1995", "ENGINEERING SINCE 1995" and a line about the Commodore and Amiga, and it is written in the first person. The brief rules all of that out: no age or years of experience up front, and the site speaks as TaktX. Use the headline and intro from the brief's section 4.1.
- **The navigation structure.** It has a flat set of files (`consultancy.md`, `workflow.md`, `about.md`). The brief's section 4 tree replaces it, with `expertise/` holding five documents, `engineering.md`, `insights/` and `cv/`.
- **The routing.** All pages live in one document and are switched by `#hash`. The brief requires a real URL per document.
- **The command handling.** It is a fixed lookup table of whole command strings, not a parser. `pwd`, `history` and `clear` only write to the status line. There is no `cat` of arbitrary files, no `cd`, `less`, `grep`, `tree`, pipes, `reboot`, `display` or assistant.
- **The logo technique.** It embeds the 1503×630 PNG as base64 and recolours it at runtime with an SVG colour filter. That PNG is the same image as `src/assets/images/taktx-logo-transparent.png`. Ship static recoloured files instead, with the chevrons at exactly `#79FFAA`.
- **The product colour strips.** Each product page has a coloured banner in the product's own colours. The brief replaces these with real product images in the monochrome renderer, with a colour view on request.
- **The afterglow implementation.** It clones the whole visible page node for every trace. Keep the effect and its timings, but bound the cost as the brief's section 3.4 asks.
- **The location line on the contact page** (a town plus "Nederland"; town removed from this copy). Leave the town out unless Eric confirms it; the current live site only says the Netherlands.

It is Dutch only and has no English version, no mobile keyboard handling and no per-document metadata. Those come from the brief.

## What this repository is

- `site/` is the company home at `/` (Dutch) and `/en/` (English). It is plain HTML with no framework: `site/template.html` is rendered with `site/i18n/nl.json` and `site/i18n/en.json` by `site/build.mjs`, a dependency-free Node script, and styled by `site/site.css`. This is what you are replacing.
- `src/` is the Angular 19 product site for TaktX Flow, served under `/flow/`. Do not restyle or restructure it. Its routes and its redirects for old URLs must keep working.
- `npm run build` runs `build:site`, `build:flow` and `build:compose` and produces `dist/pages/`. `npm run build:site` builds only the company home and is fast.
- Hosting today is GitHub Pages with the custom domain taktx.io (`site/public/CNAME`). **Every push to `main` deploys to production.**
- The current home page has good content to reuse in `site/i18n/*.json`: five product tiles (TaktX Flow, GOESB, Babbl, Terra Formata, vroemmm), the consulting text, the list of recent assignments, the about text, and a notice for visitors looking for the old BPMN platform. Product images are in `site/assets/images/`.
- There is no `CLAUDE.md`, no `docs/` folder and no test setup for `site/` yet.

## Constraints that follow from this repository

These are places where the brief asks for something the current setup does not provide. Handle them as described.

1. **Hosting moves to one small Hetzner server.** Eric has decided that the whole of taktx.io (the company home, `/flow/` and the assistant) will run on a single cheap Hetzner Cloud server, replacing GitHub Pages. See "Hosting" below. The assistant is a small server-side service on that same machine, with a provider adapter, the public corpus, rate and cost limits, and streaming. The model provider is Mistral, through its hosted API. Still build against the provider adapter so it can be swapped. With no API key configured the prompt shows an honest "assistant not available" state while everything else works.
2. **Every document needs a real URL.** The brief asks for indexable, deep-linkable routes that also read without JavaScript. Extend the existing static build so that each virtual file becomes a pre-rendered HTML page per language, and the terminal shell enhances that page in the browser. Keep `/` and `/en/` as the language roots. Do not introduce a hash-only router. The output stays static files that the proxy serves. Do not bring in a large framework for this unless you can show the current build approach cannot do it; explain the choice in your plan.
3. **One source of truth for content.** Move content into version-controlled documents with metadata, one tree per language (for example `site/content/nl/...` and `site/content/en/...`). Generate everything else from them: the pages, the virtual file system the terminal browses, the search index and the assistant's corpus. Migrate the reusable text out of `site/i18n/*.json` instead of rewriting it from scratch.
4. **The logo exists only as PNG.** There is no vector source. `site/assets/images/taktx-logo-dark.png` (600×251) has dark lettering; `src/assets/images/taktx-logo-transparent.png` (1503×630) has light lettering. The chevrons in these files are `#00CFFF`. Produce the variants the brief lists from the largest PNG by recolouring only the chevrons, and keep the geometry untouched. Ask Eric whether a vector original exists; do not redraw the logo.
5. **Fonts are self-hosted.** No requests to outside font services. IBM Plex Mono is already in `site/assets/fonts/` under the OFL. Use it, or bundle one other free monospace family, and say which and why.
6. **The Future Group logo.** The current site shows it (`site/assets/images/the-future-group.png`). The brief says not to use it without approval. Use a text link in the new design and list this as a point for Eric to confirm.
7. **Product claims.** Use only what is already public on the current site, on the linked product sites, or supplied by Eric. vroemmm has no public domain yet, so it gets no external link.
8. **The CV is not in this repository.** Build the structure, the public allowlist and the pages. Seed it only with what the current site already publishes: client, period and role for the recent assignments, and the names of earlier clients. Mark everything else as waiting for Eric's approved CV. Never fill gaps from assumptions.
9. **Rejected earlier, do not bring back:** an animated hero illustration, a career timeline on the home page, and any light green text on a light background. On light backgrounds green text is `#17663A` or darker.

## Hosting

Target: one Hetzner Cloud CX23 server in an EU location, running everything in containers.

- **Shape.** A reverse proxy that terminates TLS with automatic certificates and serves the pre-rendered site as static files, plus the assistant service behind it on the same origin (for example under `/api/assistant`), so the browser needs no cross-origin setup. Look up the current CX23 specification on Hetzner's site and keep the design within it; say so if it needs more.
- **The site stays static.** Pages are still built ahead of time and served as files. The site and the terminal must keep working when the assistant container is stopped.
- **Parity with GitHub Pages.** Reproduce what Pages does today: the `/flow/` Angular app with its fallback for client-side routes (Pages uses `404.html`), the redirects for the old URLs, the `www` and apex handling, sensible cache headers, compression and security headers.
- **Deliver in the repo:** the container definitions, a compose file, the proxy configuration, an example environment file without secrets, a deploy workflow that only runs when triggered by hand, and a runbook in `docs/` covering first-time server setup, deploy, rollback, logs, backups and certificate renewal.
- **Assistant model.** Mistral's hosted API is the provider. Read Mistral's current documentation before choosing: pick a small, inexpensive model that handles Dutch and English well and supports streaming and function calling, and state the choice, its price and where the data is processed in an ADR. Model name, API key and limits come from server-side environment variables; no key ever reaches the browser or the repository. Set conservative defaults for requests per visitor, tokens per answer and a monthly spending ceiling, and make the service refuse politely once a limit is hit. Eric supplies the key; test against the real API only when he has provided one, otherwise use the labelled mock provider.
- **Do not touch production.** Do not create servers, change DNS, add repository secrets or remove the GitHub Pages workflow. The existing Pages deploy on `main` keeps working unchanged until Eric does the cutover himself. Describe the cutover as a checklist in the runbook: bring the server up, verify it on a temporary hostname, switch DNS, then retire Pages.
- **Privacy.** Keep access logs minimal and short-lived, and say in the runbook what is logged and for how long. No third-party analytics, fonts or scripts.

Verify the setup locally by running the compose stack and testing the site, `/flow/`, the old-URL redirects and the assistant with the mock provider against it.

## How to work

- Work on a branch named `phosphor-workstation`. Never push to `main`. Never trigger the deploy workflow. Open a pull request when a phase is ready for review.
- Start by writing a short implementation plan to `docs/briefs/phosphor-workstation-plan.md`: the main technical choices, the module boundaries, the content model, the route scheme, and what you will not build in the first pass. Then stop and wait for Eric's go-ahead. This is the only planned stop before phase 1.
- Record decisions that are expensive to reverse as short ADRs in `docs/adr/`.
- Add a `CLAUDE.md` with the build commands, the module layout and the rules from this prompt that stay true after the project.
- Keep modules separate and testable, as the brief's section 8 lists them: content store and route mapping, terminal parser and engine, UI and CRT renderer, assistant adapter and endpoint, design tokens and brand assets.
- Commit in small steps with messages that say what changed.
- When a fact about Eric, a client, a product or a date is missing, leave it out and add it to the open-points list. Do not invent it.

## Phases

Finish each phase, verify it in a real browser, write a short report, and stop for review before the next.

**Phase 1: content and shell.**
The content model and migrated content in both languages. The static build with one page per document. Design tokens. The full-viewport layout with header, directory navigation, output panel, prompt and status line. Clicking through the whole site works on desktop and mobile. The no-JavaScript fallback reads well. Language switch, metadata, canonical and alternate links are in place. The old home page is replaced only on the branch.

**Phase 2: terminal engine.**
The parser and the commands in the brief's section 6, running entirely in the browser against the public virtual file system. Path handling, errors, history, tab completion, the limited pipes, `help` and `man`. Clicking a link and typing the command run the same code path. Browser back and forward work. Unit tests for the parser and each command.

**Phase 3: CRT renderer.**
Scanlines, bloom, the block cursor, phosphor afterglow on screen change, scroll and typing, the once-per-session power-on, `reboot`, and the `display` settings, as specified in the brief's section 3.4. All of it is switchable, honours `prefers-reduced-motion`, and never gets in the way of selecting, typing or screen readers.

**Phase 4: product documents and images.**
A document per product with the monochrome image renderer and the colour view. External product sites stay untouched.

**Phase 5: assistant and hosting.**
The container setup, proxy configuration, manual deploy workflow and runbook from the "Hosting" section. The routing rule between commands and questions. The assistant service with the provider adapter and a clearly labelled mock provider for development and tests only. Retrieval over the public corpus, streaming with cancel, source links, the small set of validated site actions. The evaluation set from the brief's section 7.4. Documentation for configuring a real provider.

**Phase 6: CV, verification and polish.**
The CV structure and pages with the seeded public data. The full checklist in the brief's section 8 ("Uitvoer en verificatie"), items 1 to 11, checked one by one in the browser at desktop, laptop and narrow mobile widths. Accessibility and contrast checks with the effects on. Print styles.

The brand assets outside the site (brief section 9) are a later step. Deliver only the tokens and the logo variants now.

## Verification

- Add tests that run without a browser for the parser, the virtual file system and the router, and end-to-end tests with Playwright for navigation, commands, deep links, the no-JavaScript fallback and the assistant with the mock provider. Wire them into `npm test` or a clearly named script without breaking the Angular tests.
- `npm run build` must still produce a working `dist/pages/` with `/flow/` intact. Check this before every pull request.
- Look at your own work: take screenshots at each phase and compare them against the brief and the reference prototype. Report what you saw, including what does not match yet.
- State plainly what you verified and what you did not. Do not report a feature as working unless you exercised it.

## What to hand back at the end

An implementation report in `docs/briefs/phosphor-workstation-report.md` with: what was built, what was tested and how, the files and routes that changed, how content, CV and the assistant are maintained and configured, and the list of points Eric still has to confirm. That list includes at least: the approved CV, a vector logo if one exists, use of The Future Group logo, the Mistral model and spending limits you propose, the server location, the DNS cutover date, the status and links of each product, whether the town appears on the contact page, and which Insights articles are published and approved.

Begin by reading the brief and the repository, then write the plan and stop.
