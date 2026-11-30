#!/usr/bin/env python3
"""Generate the TaktX logo variants from the original transparent PNG.

Only the chevrons change colour; geometry, letterforms and transparency stay untouched.
Source: src/assets/images/taktx-logo-transparent.png (1503x630, white letters, chevrons #00CCFF).

  dark   white letters + phosphor chevrons #79FFAA   (screens, dark backgrounds)
  light  dark letters #0B150E + print green #17663A  (paper, light backgrounds)
  black  everything #000000                           (single-colour print)
  white  everything #FFFFFF                           (single-colour on dark)

Run:  python3 tools/logo-variants.py      (needs Pillow)
Output goes to site/assets/brand/, plus og-image.png (1200x630 link preview). The results are committed; this script is the recipe.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'src/assets/images/taktx-logo-transparent.png'
OUT = ROOT / 'site/assets/brand'

VARIANTS = {
    'dark':  {'letters': (255, 255, 255), 'chevrons': (0x79, 0xFF, 0xAA)},
    'light': {'letters': (0x0B, 0x15, 0x0E), 'chevrons': (0x17, 0x66, 0x3A)},
    'black': {'letters': (0, 0, 0), 'chevrons': (0, 0, 0)},
    'white': {'letters': (255, 255, 255), 'chevrons': (255, 255, 255)},
}
WIDTHS = [None, 480, 240]  # full size, 2x header, 1x header


def chevron_share(r, g, b):
    """0..1: how much of this pixel is chevron cyan rather than white.

    The source has exactly two inks: white (255,255,255) and cyan (0,204,255). Anti-aliased edges
    between them blend linearly, so the red channel tells the mix: 255 = white, 0 = cyan.
    """
    return max(0.0, min(1.0, 1 - r / 255))


def recolour(img, letters, chevrons):
    out = Image.new('RGBA', img.size)
    src = img.load()
    dst = out.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            if a == 0:
                dst[x, y] = (0, 0, 0, 0)
                continue
            t = chevron_share(r, g, b)
            dst[x, y] = tuple(round(letters[i] * (1 - t) + chevrons[i] * t) for i in range(3)) + (a,)
    return out


def main():
    src = Image.open(SRC).convert('RGBA')
    OUT.mkdir(parents=True, exist_ok=True)
    for name, colours in VARIANTS.items():
        img = recolour(src, **colours)
        for width in WIDTHS:
            if width is None:
                target, path = img, OUT / f'taktx-logo-{name}.png'
            else:
                target = img.resize((width, round(width * img.height / img.width)), Image.LANCZOS)
                path = OUT / f'taktx-logo-{name}-{width}.png'
            target.save(path, optimize=True)
            print(path.relative_to(ROOT), target.size)
        if name == 'dark':
            og = Image.new('RGBA', (1200, 630), (0x08, 0x0E, 0x0B, 255))
            mark = img.resize((720, round(720 * img.height / img.width)), Image.LANCZOS)
            og.alpha_composite(mark, ((1200 - mark.width) // 2, (630 - mark.height) // 2))
            og.convert('RGB').save(OUT / 'og-image.png', optimize=True)
            print('site/assets/brand/og-image.png', og.size)


def partner_logos():
    """The Future Group's logo in monochrome (allowed by Eric, 2026-11-29; never as co-branding):
    every visible pixel in one tone, alpha kept, so the mark keeps its shape but not its colours."""
    src = Image.open(ROOT / 'site' / 'assets' / 'images' / 'the-future-group.png').convert('RGBA')
    for name, rgb in {'dark': (0xA2, 0xD5, 0xB0), 'print': (0x3E, 0x55, 0x46)}.items():
        alpha = src.getchannel('A')
        mono = Image.new('RGBA', src.size, rgb + (255,))
        mono.putalpha(alpha)
        mono = mono.resize((160, round(160 * src.height / src.width)), Image.LANCZOS)
        path = OUT / f'the-future-group-mono-{name}.png'
        mono.save(path, optimize=True)
        print(path.relative_to(ROOT), mono.size)


if __name__ == '__main__':
    main()
    partner_logos()
