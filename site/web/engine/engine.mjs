// Runs one line of input against the public virtual file system. Pure: the same input, session and
// catalogue give the same result. The UI renders the result; clicks and typed commands both come here.

import { parse, ParseError } from './parse.mjs';
import { getCommand, line, plain, LIMITS, guruResult } from './commands.mjs';
import { classify, forgive } from './router.mjs';
import { msg } from './messages.mjs';

/**
 * @param {string} input   the raw line
 * @param {{cwd: string, history: string[]}} session
 * @param {{vfs: import('../../lib/vfs.mjs').Vfs, text: (vpath: string) => string|undefined, lang: string}} env
 * @returns {import('./commands.mjs').Result & {kind: 'command'|'question'|'notFound'|'empty'|'error'}}
 */
export function execute(input, session, env) {
  const { lang } = env;
  input = forgive(input);
  const route = classify(input);
  if (route.kind === 'empty') return { kind: 'empty' };
  // ask takes the rest of the line verbatim: questions may contain quotes, ? or | without being
  // shell syntax. ask --new forgets the conversation of this tab.
  const asked = /^ask(?:\s+([\s\S]*))?$/i.exec(String(input).trim());
  if (asked) {
    const rest = (asked[1] ?? '').trim();
    if (rest === '--new' || rest === '--clear') return { kind: 'command', effect: 'askReset', lines: [line({ t: msg(lang, 'aiCleared'), c: 'meta' })] };
    if (!rest) return { kind: 'command', error: true, lines: [line({ t: msg(lang, 'missingOperand', { cmd: 'ask', usage: 'ask <question>' }), c: 'err' })] };
    return { kind: 'question', effect: 'ask', question: rest, lines: [] };
  }
  // match (alias opdracht) opens the assignment check; text after it is taken verbatim into the form.
  const matched = /^(?:match|opdracht)(?:\s+([\s\S]*))?$/i.exec(String(input).trim());
  if (matched) return { kind: 'command', effect: 'match', text: (matched[1] ?? '').trim(), lines: [] };
  if (route.kind === 'destructive') {
    const g = guruResult(route.text, 'destructive');
    return { kind: 'destructive', ...g, lines: [line({ t: msg(lang, 'readOnly'), c: 'meta' })] };
  }
  if (route.kind === 'question') {
    return { kind: 'question', effect: 'ask', question: route.text, lines: [] };
  }
  if (route.kind === 'notFound') {
    const lines = [line({ t: msg(lang, 'notFound', { cmd: route.name }), c: 'err' })];
    if (route.maybeQuestion) lines.push(line({ t: msg(lang, 'notFoundQuestion'), c: 'meta' }));
    return { kind: 'notFound', error: true, lines };
  }

  let stages;
  try {
    stages = parse(input);
  } catch (e) {
    if (e instanceof ParseError) return { kind: 'error', error: true, lines: [line({ t: msg(lang, e.code, { detail: e.detail }), c: 'err' })] };
    throw e;
  }

  let input_ = null;
  let result = null;
  for (let i = 0; i < stages.length; i++) {
    const { name, args } = stages[i];
    const def = getCommand(name);
    if (!def) return { kind: 'notFound', error: true, lines: [line({ t: msg(lang, 'notFound', { cmd: name }), c: 'err' })] };
    const last = i === stages.length - 1;
    if (stages.length > 1) {
      if (!last && def.pipe === 'none') return pipeError(lang, name);
      if (i > 0 && def.pipe !== 'filter' && name !== 'cat') return pipeError(lang, name);
    }
    const ctx = { vfs: env.vfs, text: env.text, lang, cwd: session.cwd, history: session.history, input: input_, inPipe: stages.length > 1, display: env.display?.(), textMode: env.textMode?.() };
    result = def.run(ctx, args);
    if (result.error || last) break;
    input_ = (result.lines ?? []).map(plain);
  }
  if (result.lines && result.lines.length > LIMITS.lines) result.lines = result.lines.slice(0, LIMITS.lines);
  return { kind: 'command', ...result };
}

const pipeError = (lang, name) => ({ kind: 'error', error: true, lines: [line({ t: msg(lang, 'notInPipe', { cmd: name }), c: 'err' })] });

/** The command a click on a document link runs: `cd` for a directory index, `cat` for a file. */
export function commandForVpath(vpath, cwd) {
  if (vpath === 'help.md') return 'help';
  if (vpath === 'contact.md') return 'contact';
  if (vpath === 'README.md') return 'cd ~';
  if (vpath.endsWith('/README.md') || vpath.endsWith('/')) {
    const dir = vpath.replace(/README\.md$/, '');
    return `cd ~/${dir.replace(/\/$/, '')}`;
  }
  const rel = vpath.startsWith(cwd) && !vpath.slice(cwd.length).includes('/') ? vpath.slice(cwd.length) : `~/${vpath}`;
  return `cat ${rel}`;
}
