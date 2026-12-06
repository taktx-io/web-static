// Tab completion for commands, options and virtual paths. Pure.

import { COMMANDS, getCommand } from './commands.mjs';
import { isDir, baseName, displayName } from '../../lib/routes.mjs';

const OPTIONS = {
  ls: ['-l', '-a', '-la'], grep: ['-i'], head: ['-n'], tail: ['-n'], wc: ['-l', '-w', '-c'], find: ['-name'], view: ['--color'],
};

const commonPrefix = (list) => list.reduce((a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i); });

/**
 * @param {string} input  current input value
 * @param {number} caret  caret position
 * @param {{vfs, cwd: string}} env
 * @returns {{value: string, caret: number, options: string[]}}  value/caret unchanged and options [] when nothing completes
 */
export function complete(input, caret, env) {
  const before = input.slice(0, caret);
  const after = input.slice(caret);
  const stageStart = before.lastIndexOf('|') + 1;
  const stage = before.slice(stageStart);
  const m = /(\S*)$/.exec(stage);
  const token = m[1];
  const tokenStart = caret - token.length;
  const words = stage.trim().split(/\s+/).filter(Boolean);
  const isFirst = words.length === 0 || (words.length === 1 && !/\s$/.test(stage));

  let candidates;
  let addSpace = true;
  if (isFirst) {
    candidates = COMMANDS.map((d) => d.name).filter((n) => n.startsWith(token));
  } else if (token.startsWith('-')) {
    candidates = (OPTIONS[words[0]] ?? []).filter((o) => o.startsWith(token));
  } else if (words[0] === 'man') {
    const products = env.vfs.children('products/').filter(isDir).map((p) => baseName(p).replace(/\/$/, ''));
    candidates = [...COMMANDS.map((d) => d.name), ...products].filter((n) => n.startsWith(token));
  } else if (getCommand(words[0])) {
    const slash = token.lastIndexOf('/');
    const dirPart = slash >= 0 ? token.slice(0, slash + 1) : '';
    const namePart = token.slice(slash + 1);
    const hit = env.vfs.lookup(dirPart || '.', env.cwd);
    if (hit.kind !== 'dir') return none(input, caret);
    const names = env.vfs.children(hit.vpath).map((p) => (isDir(p) ? baseName(p) : displayName(p)));
    let matches = names.filter((n) => n.startsWith(namePart));
    if (!matches.length) matches = names.filter((n) => n.toLowerCase().startsWith(namePart.toLowerCase()));
    candidates = matches.map((n) => dirPart + n);
    addSpace = !(candidates.length === 1 && candidates[0].endsWith('/'));
  } else {
    return none(input, caret);
  }

  if (!candidates.length) return none(input, caret);
  if (candidates.length === 1) {
    const insert = candidates[0] + (addSpace && !after.startsWith(' ') ? ' ' : '');
    return { value: input.slice(0, tokenStart) + insert + after, caret: tokenStart + insert.length, options: [] };
  }
  const prefix = commonPrefix(candidates);
  const value = input.slice(0, tokenStart) + prefix + after;
  return { value, caret: tokenStart + prefix.length, options: candidates.map((c) => c.slice(c.lastIndexOf('/', c.length - 2) + 1)) };
}

const none = (value, caret) => ({ value, caret, options: [] });
