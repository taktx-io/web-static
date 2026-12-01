// Deterministic router (brief §7.1): decides, without any model, whether a submitted line is a known
// command, a natural-language question for the assistant, or an unknown command.
// Known commands are always handled locally, syntax errors included. An unknown single command-like
// word, or anything with options or shell syntax, is "command not found" — never sent to the AI.

import { COMMAND_NAMES } from './commands.mjs';

const QUESTION_WORDS = new Set([
  // nl
  'wat', 'wie', 'waar', 'wanneer', 'waarom', 'hoe', 'welke', 'welk', 'kan', 'kun', 'kunt', 'heeft', 'heb', 'hebben',
  'is', 'zijn', 'doet', 'doe', 'werkt', 'vertel', 'leg', 'geef', 'zou', 'mag', 'wil',
  // en
  'what', 'who', 'where', 'when', 'why', 'how', 'which', 'can', 'could', 'does', 'do', 'did', 'has', 'have', 'is', 'are',
  'tell', 'explain', 'show', 'would', 'should', 'may', 'will',
]);
// Attempts to break things get the Guru Meditation easter egg (plan §5a) instead of "not found".
const DESTRUCTIVE = /^(?:sudo|su|rm|rmdir|format|mkfs(?:\.\w+)?|dd|shutdown|halt|poweroff|init\s+0|kill\s+-9|killall|chmod\s+-R|chown\s+-R)(?:\s|$)|^:\s*\(\s*\)\s*\{/;
const SHELLISH = /(^|\s)-{1,2}\w|[|;&<>`$\\=]|\/|~|\.\w{1,4}(\s|$)/;

// What a shell would actually run: `\rm`, `'rm'`, `/bin/rm`, `command rm` and `env rm` are all rm.
function unwrap(text) {
  let t = text, prev;
  do {
    prev = t;
    t = t.replace(/^(?:command|builtin|exec|env|nohup|time)\s+/, '')
      .replace(/^\\/, '')
      .replace(/^(['"])([^'"\s]+)\1(?=\s|$)/, '$2')
      .replace(/^(?:\/usr)?(?:\/local)?\/s?bin\//, '');
  } while (t !== prev);
  return t;
}

/**
 * @returns {{kind: 'empty'} | {kind: 'destructive', text: string} | {kind: 'command', name: string} | {kind: 'question', text: string}
 *          | {kind: 'notFound', name: string, maybeQuestion: boolean}}
 */
/**
 * Forgiving single words: "Reboot", "HELP" or "ls." are the command (phones capitalise the first
 * letter, people end with a full stop). Only a line of one word: "Help me with…" stays a question.
 */
export function forgive(input) {
  const text = String(input ?? '').trim();
  const m = /^([A-Za-z][A-Za-z0-9-]*)[.!]?$/.exec(text);
  if (!m) return input;
  const lower = m[1].toLowerCase();
  return lower !== text && COMMAND_NAMES.includes(lower) ? lower : input;
}

export function classify(input) {
  const text = String(forgive(input) ?? '').trim();
  if (!text) return { kind: 'empty' };
  if (DESTRUCTIVE.test(unwrap(text))) return { kind: 'destructive', text };
  const first = text.split(/\s+/)[0];
  if (COMMAND_NAMES.includes(first)) return { kind: 'command', name: first };
  const words = text.split(/\s+/);
  const lowerFirst = first.toLowerCase().replace(/[^\p{L}]/gu, '');
  const looksLikeSentence = !SHELLISH.test(text) && (
    /[?？]$/.test(text)
    || (words.length >= 3 && QUESTION_WORDS.has(lowerFirst))
    || words.length >= 5
  );
  if (looksLikeSentence) return { kind: 'question', text };
  return { kind: 'notFound', name: first.slice(0, 40), maybeQuestion: words.length >= 3 && !SHELLISH.test(text) };
}
