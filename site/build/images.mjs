// Product images: resolve the original, render the phosphor version once per source, and describe
// both for the page template and the virtual file system.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';
import { decodeImage, renderPhosphor, encodeIndexedPng, asciiArt, PALETTE } from './phosphor-image.mjs';

/**
 * Where an image URL lives in the repository. Company-site images are under site/assets; the Flow
 * product site's own public screenshots are reused from src/assets (served under /flow/assets/),
 * so they are never copied or changed.
 */
export function sourceFile(root, src) {
  if (src.startsWith('/assets/')) return join(root, 'site', src);
  if (src.startsWith('/flow/assets/')) return join(root, 'src', src.slice('/flow/'.length));
  throw new Error(`image ${src}: must be under /assets/ or /flow/assets/`);
}

/**
 * @param {string} root      repository root
 * @param {string} outDir    dist/site
 * @param {Array<{src: string, invert?: boolean|'auto'}>} images
 * @returns {Map<string, {mono: string, monoWidth: number, monoHeight: number, width: number, height: number, size: number, inverted: boolean, ascii: string[]}>}
 */
export function renderImages(root, outDir, images) {
  const out = new Map();
  const dir = join(outDir, 'assets', 'phosphor');
  mkdirSync(dir, { recursive: true });
  for (const img of images) {
    const key = `${img.src}|${img.invert ?? 'auto'}`;
    if (out.has(key)) continue;
    const file = sourceFile(root, img.src);
    if (!existsSync(file)) throw new Error(`image ${img.src}: file not found (${file})`);
    const decoded = decodeImage(file);
    const rendered = renderPhosphor(decoded, { invert: img.invert ?? 'auto' });
    const png = encodeIndexedPng(rendered);
    const hash = createHash('sha256').update(readFileSync(file)).update(JSON.stringify([PALETTE, img.invert ?? 'auto', rendered.width])).digest('hex').slice(0, 10);
    const name = `${basename(img.src).replace(/\.\w+$/, '')}-${hash}.png`;
    writeFileSync(join(dir, name), png);
    out.set(key, {
      mono: `/assets/phosphor/${name}`, monoWidth: rendered.width, monoHeight: rendered.height,
      width: decoded.width, height: decoded.height, size: statSync(file).size, inverted: rendered.inverted,
      ascii: asciiArt(rendered),
    });
  }
  return out;
}

export const imageKey = (img) => `${img.src}|${img.invert ?? 'auto'}`;
export const imageName = (img) => img.name ?? basename(img.src);
