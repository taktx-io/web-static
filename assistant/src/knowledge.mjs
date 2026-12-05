// The assistant's knowledge: only the public corpus and catalogue the site build publishes
// (assets/corpus.<lang>.json, assets/vfs.<lang>.json, assets/stage.<lang>.json). Nothing else on disk is ever read.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { passages, createIndex } from './retrieve.mjs';
import { createEntities } from './entities.mjs';
import { stageIndex } from './stage.mjs';

export const LANGS = ['nl', 'en'];

export function loadKnowledge(siteDir) {
  const k = {};
  for (const lang of LANGS) {
    const corpus = JSON.parse(readFileSync(join(siteDir, 'assets', `corpus.${lang}.json`), 'utf8'));
    const vfs = JSON.parse(readFileSync(join(siteDir, 'assets', `vfs.${lang}.json`), 'utf8'));
    const stageFile = join(siteDir, 'assets', `stage.${lang}.json`);
    const items = passages(corpus.docs);
    const docs = new Map(vfs.docs.map((d) => [d.path, d]));
    k[lang] = {
      index: createIndex(items),
      items,
      docs,
      entities: createEntities(docs),
      stage: stageIndex(existsSync(stageFile) ? JSON.parse(readFileSync(stageFile, 'utf8')) : null),
      dirs: new Set(vfs.docs.filter((d) => d.path.endsWith('README.md')).map((d) => d.path.replace(/README\.md$/, ''))),
    };
  }
  return k;
}

/** Common NL / EN words to guess the language of a question (answers follow the question). */
const NL = new Set('de het een is zijn wat wie waar hoe welke heeft hebben kan kun niet wel ook voor met van bij naar over eric zijn haar jullie je mij mijn deze dit dat op en er draait werkt gebruikt doet zit'.split(' '));
const EN = new Set('the a an is are what who where how which has have can could not also for with of at to about his her you your me my this that these does do'.split(' '));
export function detectLang(text, fallback = 'nl') {
  let nl = 0, en = 0;
  for (const w of String(text).toLowerCase().split(/[^a-zà-ÿ]+/)) { if (NL.has(w)) nl++; if (EN.has(w)) en++; }
  if (nl === en) return fallback;
  return nl > en ? 'nl' : 'en';
}

/**
 * The sources as the browser gets them: one entry per document, numbered by its first passage, with
 * `ns` holding every passage number of that document, so a reference to any of them ("[3]") finds it.
 */
export function listSources(sources, k) {
  const byPath = new Map();
  sources.forEach((s, i) => {
    const e = byPath.get(s.path);
    if (e) e.ns.push(i + 1);
    else byPath.set(s.path, { n: i + 1, ns: [i + 1], path: s.path, title: s.title, url: k.docs.get(s.path)?.url ?? s.url });
  });
  return [...byPath.values()];
}
