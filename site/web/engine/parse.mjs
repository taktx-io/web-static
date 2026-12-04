// Tokenizer and parser for the virtual terminal. Pure, bounded, no evaluation of any kind.
//
// Supported: words separated by whitespace, '…' and "…" quoting, backslash escapes outside single
// quotes, and `|` between at most MAX_STAGES commands. Everything a real shell would interpret
// further (; & && || > < ` $( ) and so on) is refused with a clear error, never passed on.
// There is no globbing or variable expansion: `*` and `?` are ordinary characters (find -name uses
// them as its own pattern).

export const MAX_INPUT = 300;
export const MAX_STAGES = 3;

export class ParseError extends Error {
  constructor(code, detail) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

const FORBIDDEN = new Map([
  [';', ';'], ['&', '&'], ['>', '>'], ['<', '<'], ['`', '`'], ['$', '$'], ['(', '('], [')', ')'],
]);

/**
 * @param {string} input
 * @returns {Array<string | {pipe: true}>}  words, and pipe markers
 */
export function tokenize(input) {
  if (typeof input !== 'string') throw new ParseError('empty');
  if (input.length > MAX_INPUT) throw new ParseError('tooLong', MAX_INPUT);
  const out = [];
  let word = null;
  let i = 0;
  const flush = () => { if (word !== null) { out.push(word); word = null; } };
  while (i < input.length) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t' || ch === '\n') { flush(); i++; continue; }
    if (ch === '|') {
      if (input[i + 1] === '|') throw new ParseError('syntax', '||');
      flush(); out.push({ pipe: true }); i++; continue;
    }
    if (ch === "'") {
      const end = input.indexOf("'", i + 1);
      if (end < 0) throw new ParseError('unclosedQuote', "'");
      word = (word ?? '') + input.slice(i + 1, end);
      i = end + 1; continue;
    }
    if (ch === '"') {
      let j = i + 1; let buf = '';
      while (j < input.length && input[j] !== '"') {
        if (input[j] === '\\' && (input[j + 1] === '"' || input[j + 1] === '\\')) { buf += input[j + 1]; j += 2; continue; }
        buf += input[j]; j++;
      }
      if (j >= input.length) throw new ParseError('unclosedQuote', '"');
      word = (word ?? '') + buf;
      i = j + 1; continue;
    }
    if (ch === '\\') {
      if (i + 1 >= input.length) throw new ParseError('syntax', '\\');
      word = (word ?? '') + input[i + 1];
      i += 2; continue;
    }
    if (FORBIDDEN.has(ch)) throw new ParseError('unsupported', ch === '$' && input[i + 1] === '(' ? '$(' : (ch === '&' && input[i + 1] === '&' ? '&&' : ch));
    word = (word ?? '') + ch;
    i++;
  }
  flush();
  return out;
}

/**
 * @returns {Array<{name: string, args: string[]}>}  one entry per pipeline stage; [] for empty input
 */
export function parse(input) {
  const tokens = tokenize(input);
  if (tokens.length === 0) return [];
  const stages = [[]];
  for (const t of tokens) {
    if (typeof t === 'object') stages.push([]);
    else stages[stages.length - 1].push(t);
  }
  if (stages.some((s) => s.length === 0)) throw new ParseError('syntax', '|');
  if (stages.length > MAX_STAGES) throw new ParseError('tooManyStages', MAX_STAGES);
  return stages.map(([name, ...args]) => ({ name, args }));
}

/**
 * Option parsing for one command. Accepts combined short flags (-la), valued options (-n 5, -n5),
 * long flags (--color) and `--` to end options. Unknown options are errors, never ignored silently.
 * @param {string[]} args
 * @param {{flags?: string, valued?: Record<string, 'number'|'string'>, long?: string[]}} spec
 * @returns {{flags: Set<string>, values: Record<string, any>, operands: string[]} | {error: string, option: string}}
 */
export function parseOptions(args, spec = {}) {
  const flags = new Set();
  const values = {};
  const operands = [];
  const valued = spec.valued ?? {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { operands.push(...args.slice(i + 1)); break; }
    if (a.startsWith('--') && a.length > 2) {
      const name = a.slice(2);
      if (!(spec.long ?? []).includes(name)) return { error: 'unknownOption', option: a };
      flags.add(name); continue;
    }
    if (a.startsWith('-') && a.length > 1 && !/^-\d/.test(a)) {
      if (valued[a.slice(1)] !== undefined) {
        const key = a.slice(1);
        const v = args[++i];
        if (v === undefined) return { error: 'missingValue', option: a };
        const parsed = valued[key] === 'number' ? Number(v) : v;
        if (valued[key] === 'number' && (!Number.isInteger(parsed) || parsed < 0 || parsed > 1000)) return { error: 'badValue', option: a };
        values[key] = parsed; continue;
      }
      for (let k = 1; k < a.length; k++) {
        const f = a[k];
        if (valued[f] === 'number' && k === 1 && /^\d+$/.test(a.slice(2))) { values[f] = Number(a.slice(2)); break; }
        if (!(spec.flags ?? '').includes(f)) return { error: 'unknownOption', option: `-${f}` };
        flags.add(f);
      }
      continue;
    }
    operands.push(a);
  }
  return { flags, values, operands };
}
