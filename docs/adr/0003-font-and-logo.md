# ADR 0003 — IBM Plex Mono, and logo variants recoloured from the PNG

Status: accepted (phase 1) · Date: 2026-11-29

## Font

The brief allows one bundled free monospace family for consistent metrics. We use **IBM Plex Mono**
(SIL Open Font License), self-hosted from `site/assets/fonts/` in weights 400, 500, 600 and 700.
The stack keeps the brief's fallbacks: `"IBM Plex Mono", "SFMono-Regular", "Cascadia Code", "Fira Code",
Consolas, "Liberation Mono", monospace`.

Why: it was already licensed and in the repository; it has good Dutch diacritics and distinct 0/O and
1/l; four weights give hierarchy without a second family; and a single bundled font gives identical
metrics for the prompt label, the input and (phase 3) the caret overlay on every OS. The system-font
stack alone renders differently per platform; in a Linux container it fell back to Liberation Mono.
No requests go to external font services.

## Logo

There is no vector source in the repository. `tools/logo-variants.py` recolours only the chevrons of
`src/assets/images/taktx-logo-transparent.png` (1503×630). The source has two inks, white and
`#00CCFF`; the red channel gives the mix at anti-aliased edges, so the replacement keeps edges and alpha
exactly. Variants in `site/assets/brand/`: dark (white + `#79FFAA`), light (`#0B150E` + `#17663A`),
black, white, each at full size, 480 and 240 px, plus a 1200×630 Open Graph image. Geometry is untouched.

If Eric has a vector original, replace the PNG source and re-run the script (`npm run logo`).
