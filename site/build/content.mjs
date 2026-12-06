// Content store: loads site/content/<lang>/ into a validated catalogue.
// The catalogue is the single source for pages, the virtual file system, the search index and
// (later) the assistant corpus. The build fails on anything inconsistent.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { LANGS } from '../lib/routes.mjs';

const FIELDS = {
  title: 'string', label: 'string', description: 'string', order: 'number', nav: 'boolean',
  listing: 'boolean', status: 'string', updated: 'date', images: 'array', links: 'array',
  author: 'string', published: 'date', source: 'string', aliases: 'array', quotes: 'array',
};
const REQUIRED = ['title', 'label', 'description', 'updated'];
const STATUSES = ['realised', 'in-review', 'prototype', 'in-development'];

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

/** Split "---\nyaml\n---\nbody" into [frontMatter, body]. */
export function splitFrontMatter(src, file) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(src);
  if (!m) throw new Error(`${file}: missing front matter`);
  return [parseYaml(m[1]) ?? {}, m[2]];
}

function validate(meta, file) {
  const errors = [];
  for (const [k, v] of Object.entries(meta)) {
    const type = FIELDS[k];
    if (!type) { errors.push(`unknown field "${k}"`); continue; }
    const ok = type === 'array' ? Array.isArray(v)
      : type === 'date' ? (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) || v instanceof Date
      : typeof v === type;
    if (!ok) errors.push(`field "${k}" should be ${type}`);
  }
  for (const k of REQUIRED) if (meta[k] === undefined) errors.push(`missing "${k}"`);
  if (meta.aliases && !meta.aliases.every((a) => typeof a === 'string' && a.trim())) errors.push('aliases must be non-empty strings');
  if (meta.quotes && !meta.quotes.every((q) => typeof q === 'string' && q.trim().length >= 10 && q.length <= 240)) errors.push('quotes must be strings of 10–240 characters');
  if (meta.status && !STATUSES.includes(meta.status)) errors.push(`status must be one of ${STATUSES.join(', ')}`);
  for (const img of meta.images ?? []) {
    if (!img.src || !img.alt) errors.push('every image needs src and alt');
    const extra = Object.keys(img).filter((k) => !['src', 'alt', 'concept', 'invert', 'name'].includes(k));
    if (extra.length) errors.push(`unknown image field(s) ${extra.join(', ')}`);
    if (img.name && !/^[a-z0-9][a-z0-9._-]*\.(png|jpe?g)$/.test(img.name)) errors.push(`image name "${img.name}" must be a simple file name`);
  }
  if (errors.length) throw new Error(`${file}: ${errors.join('; ')}`);
  if (meta.updated instanceof Date) meta.updated = meta.updated.toISOString().slice(0, 10);
  return meta;
}

/**
 * @returns {{ langs: Record<string, { strings: object, docs: Map<string, {path, meta, body, file}> }> }}
 */
export function loadContent(root) {
  const langs = {};
  for (const lang of LANGS) {
    const base = join(root, lang);
    const strings = parseYaml(readFileSync(join(base, '_site.yaml'), 'utf8'));
    const docs = new Map();
    for (const file of walk(base)) {
      const rel = relative(base, file).split(sep).join('/');
      if (rel.split('/').some((s) => s.startsWith('_'))) continue;
      if (!rel.endsWith('.md')) throw new Error(`${file}: only .md documents belong in the content tree`);
      const [meta, body] = splitFrontMatter(readFileSync(file, 'utf8'), file);
      docs.set(rel, { path: rel, meta: validate(meta, file), body, file });
    }
    langs[lang] = { strings, docs };
  }

  // Every language has exactly the same tree, and every directory has a README.md.
  const [first, ...rest] = LANGS;
  const firstPaths = [...langs[first].docs.keys()].sort().join('\n');
  for (const l of rest) {
    const paths = [...langs[l].docs.keys()].sort().join('\n');
    if (paths !== firstPaths) throw new Error(`content trees differ between ${first} and ${l}`);
  }
  for (const p of langs[first].docs.keys()) {
    const dirs = p.split('/').slice(0, -1);
    for (let i = 1; i <= dirs.length; i++) {
      const readme = dirs.slice(0, i).join('/') + '/README.md';
      if (!langs[first].docs.has(readme)) throw new Error(`directory ${dirs.slice(0, i).join('/')}/ has no README.md`);
    }
  }
  if (!langs[first].docs.has('README.md')) throw new Error('content root has no README.md');
  return { langs };
}
