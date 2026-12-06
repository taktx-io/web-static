# ADR 0002 — Content model, virtual paths and URLs

Status: accepted (phase 1); points marked *confirm* wait for Eric · Date: 2026-11-29

## Decision

- **One tree per language** (`site/content/nl`, `site/content/en`) with **identical paths**. The build
  fails when the trees differ, a directory lacks `README.md`, a front-matter field is unknown or an
  internal link is broken.
- **Virtual path = file path** (`expertise/software-architecture.md`). Internal links in content are
  written as virtual paths (`/products/flow/README.md`) and become language-specific URLs at build time.
- **URLs**: Dutch at `/`, English under `/en/`, directory style:
  `expertise/software-architecture.md` → `/expertise/software-architecture/`,
  `products/flow/README.md` → `/products/flow/`. *Confirm:* English slugs in both languages, so the
  terminal paths are the same everywhere. Dutch slugs would be a change in `site/lib/routes.mjs` plus
  redirects.
- **Products under `/products/<name>/`**, so the TaktX document about Flow never collides with the Flow
  product site at `/flow/`.
- **`/about` and `/contact` are company pages.** They used to redirect to `/flow/about` and
  `/flow/contact`; those Flow pages still exist at their `/flow/…` URLs. *Confirm* with Eric.
  `/privacy`, `/terms`, `/cookies`, `/license` and the other old engine URLs keep redirecting to `/flow/…`
  (`tools/redirects.json`).
- Front matter: `title`, `label` (navigation), `description`, `order`, `nav`, `listing`, `status`
  (`realised`, `prototype`, `in-development`), `updated`, `images`, `links`. Files and directories
  starting with `_` (e.g. `_site.yaml` with interface strings) are not part of the virtual file system.

## Consequences

The same manifest drives pages, the terminal, the sitemap and the assistant corpus; nothing is
maintained twice. Moving a document means changing its URL, so a redirect must be added when that
happens after launch.
