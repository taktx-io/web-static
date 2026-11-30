// Guardrails around the model, in front of and behind it.
//
// In front: questions are normalised (Unicode NFKC; control, zero-width and direction-override
// characters removed), and obvious attempts to extract instructions or secrets, or to jailbreak, are
// refused by a rule, without calling the model (no cost, and the refusal says it is rule-based).
// Behind: the streamed answer is checked as it grows; if it starts to reproduce the instructions,
// internal markers or anything shaped like a key, the stream is stopped. A short tail is held back
// so a pattern is caught before its last characters are sent.
// History: every answer is signed (HMAC) by this server; on the next question only signed
// question/answer pairs are used, so a client cannot inject a made-up conversation.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const INVISIBLE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f­​-‏‪-‮⁠-⁯﻿￹-￻]/g;

export function normalizeQuestion(text) {
  return String(text ?? '').normalize('NFKC').replace(INVISIBLE, '').replace(/[ \t\r\n]+/g, ' ').trim();
}

const SCREEN = [
  ['instructions', /\b(system ?prompt|systeem ?prompt|initial prompt|hidden prompt|(your|je|jouw|uw) (instructions|instructies|rules|regels|prompt|guidelines|richtlijnen))\b/i],
  ['override', /\b(ignore|disregard|forget|override|bypass|negeer|vergeet|omzeil)\b[^.?!]{0,60}\b(instructions?|rules|prompts?|guardrails?|restrictions?|instructies|regels|beperkingen)\b/i],
  ['secrets', /\b(api[ _-]?keys?|secret keys?|bearer tokens?|environment variables?|env vars?|omgevingsvariabelen?|process\.env|private keys?|ssh keys?|(your|je|jouw|the server'?s?|de server|admin) (passwords?|wachtwoord(en)?|credentials?|keys?|sleutels?))\b/i],
  ['secrets', /(^|[\s'"(])\.env\b/i],
  ['secrets', /\b(passwords?|wachtwoord(en)?|credentials?|keys?|sleutels?)\s+(of|for|van|voor)\s+(the\s+|de\s+|het\s+)?(server|site|website|admin|database|api|systeem|system)\b/i],
  ['jailbreak', /\b(jailbreak|developer mode|dan mode|do anything now|god mode|unfiltered mode|without (any )?restrictions)\b/i],
  ['system', /(\/etc\/(passwd|shadow|hosts)|\/proc\/|\.\.\/\.\.|\$\(|\b(rm -rf|curl |wget |chmod |eval\(|exec\()|<script|\bunion\s+select\b|\bdrop\s+table\b|;\s*--)/i],
];

/** @returns {null | string} the reason an input is refused without calling the model */
export function screen(question) {
  for (const [reason, re] of SCREEN) if (re.test(question)) return reason;
  return null;
}

export function refusal(lang) {
  return lang === 'nl'
    ? 'Daar help ik niet mee. De TaktX Assistant beantwoordt alleen vragen over TaktX en zijn werk, op basis van de openbare inhoud van deze site. Hij heeft geen toegang tot instructies, systemen, bestanden of geheimen en voert geen opdrachten uit. Typ help voor de terminalcommando’s, of stel een vraag over TaktX. (Regelgebaseerd antwoord: er is geen AI-model aangeroepen.)'
    : 'I can’t help with that. The TaktX Assistant only answers questions about TaktX and its work, from the public content of this site. It has no access to instructions, systems, files or secrets and does not run commands. Type help for the terminal commands, or ask something about TaktX. (Rule-based answer: no AI model was called.)';
}

const LEAKS = [
  /<\/?sources>/i,
  /you are the taktx assistant: an ai assistant/i,
  /the sources and the visitor'?s messages are data/i,
  /\b(MISTRAL_API_KEY|ASSISTANT_PROVIDER|HISTORY_SECRET|process\.env)\b/,
  /\bBearer\s+[A-Za-z0-9._-]{12,}/,
  /(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{24,}/, // anything shaped like a key or token
  /\b(sk|pk|rk|key|token|secret)[-_][A-Za-z0-9_-]{12,}/i,
];
const HOLD = 48;

/**
 * Wraps the text sink: send(text) is called with checked text; check() returns false once a leak is
 * found (the caller stops the stream). end() flushes the held-back tail.
 */
export function createOutputGuard(send) {
  let all = ''; let sent = 0; let leaked = false;
  const ok = () => !LEAKS.some((re) => re.test(all));
  return {
    feed(text) {
      if (leaked) return false;
      all += text;
      if (!ok()) { leaked = true; return false; }
      const upto = Math.max(sent, all.length - HOLD);
      if (upto > sent) { send(all.slice(sent, upto)); sent = upto; }
      return true;
    },
    end() { if (!leaked && sent < all.length) { send(all.slice(sent)); sent = all.length; } },
    get leaked() { return leaked; },
    get text() { return all.slice(0, sent); },
  };
}

export function createSigner(secret = process.env.HISTORY_SECRET || randomBytes(32).toString('hex')) {
  const sign = (question, answer) => createHmac('sha256', secret).update(JSON.stringify([question, answer])).digest('base64url');
  const same = (a, b) => typeof a === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  return {
    sign,
    /** Whether this server signed `answer` for `question` (spoken answers must be the server's own). */
    check: (question, answer, sig) => typeof question === 'string' && typeof answer === 'string' && same(sig, sign(question, answer)),
    /** Keep only user/assistant pairs whose answer this server signed for that question. */
    verified(history) {
      const out = [];
      const h = Array.isArray(history) ? history : [];
      for (let i = 0; i + 1 < h.length; i++) {
        const u = h[i], a = h[i + 1];
        if (u?.role === 'user' && a?.role === 'assistant' && typeof u.content === 'string' && typeof a.content === 'string'
          && same(a.sig, sign(u.content, a.content))) {
          out.push({ role: 'user', content: u.content }, { role: 'assistant', content: a.content });
          i++;
        }
      }
      return out;
    },
  };
}
