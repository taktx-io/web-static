# ADR 0005 — Render product images to phosphor at build time

Status: accepted (phase 4) · Date: 2026-11-30

## Context

Brief §3.5 asks for a reusable CRT image renderer: luminance to phosphor green, about 16 intensity
levels, subtle ordered dithering, a reduced render resolution (320–480 logical px), the same optics as
the rest of the screen, and the untouched original on request (`view <file> --color`).

## Decision

- The renderer is a pure module, `site/build/phosphor-image.mjs`, run **by the site build**, not in the
  browser. Per image: area-average downscale (360 px wide for landscape, ~120 for portraits), luminance,
  auto levels (2nd–98th percentile), 4×4 Bayer dithering at 0.85 amplitude, 16-colour phosphor palette,
  written as a 4-bit indexed PNG (4–20 kB each) under a content-hashed name.
- Light UI screenshots are **inverted automatically** (median luminance > 0.62): a dark background with
  bright lines reads like a terminal and stays legible. `invert: true|false` in front matter overrides.
- Pages show the rendering at 2× with `image-rendering: pixelated`, inside a link to the original.
  With JavaScript the click runs `view <image> --color`, which opens a native modal `<dialog>` with a
  colour/phosphor toggle. Without JavaScript the link opens the original file. Print uses the original.
- Images are files in the virtual file system, next to their document (`products/babbl/babbl.jpg`):
  `ls`, `ls -l`, `tree`, `find` list them; `cat`, `grep`, `head`, `tail`, `wc` refuse them as images.
- Originals are never copied or changed. Flow's screenshots are read from `src/assets` and linked at
  `/flow/assets/…`, the URL the Flow site already serves them at.
- Decoding uses two small pure-JS devDependencies, `pngjs` and `jpeg-js`; the PNG encoder uses Node's
  own `zlib`. Nothing of this ships to the browser.

## Why not a canvas renderer in the browser

Build-time rendering costs visitors no CPU or battery, works without JavaScript and for crawlers and link
previews, is deterministic and testable, and the output is smaller than the originals. A canvas renderer
would only add live parameters, which nobody asked for.

## Consequences

Adding an image means adding it to a document's front matter; the build renders it. The build takes
about half a second longer for seven images.
