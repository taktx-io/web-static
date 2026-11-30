// Checks text for private data without containing that data: the home town and birth year are
// stored only as SHA-256 hashes of lower-case words; phone numbers and e-mail addresses are found by
// pattern (the only address allowed in public output is the business address).

import { createHash } from 'node:crypto';

const PRIVATE_WORDS = new Set([
  'd22bbc7d68f7007b9f5b4f7570d6669500dd38d66ce80628108d17a8d78b7ed3', // home town
  '0a95adbf8581859ae0cc477127abeaf4ad89916405c41855af8fbc482e1634e8', // birth year
]);
const ALLOWED_EMAILS = new Set(['eric.hendriks@taktx.io']);

/** @returns {string[]} reasons, empty when the text is clean */
export function privateFindings(text) {
  const found = [];
  for (const w of new Set(String(text).toLowerCase().split(/[^a-z0-9à-ÿ]+/))) {
    if (w && PRIVATE_WORDS.has(createHash('sha256').update(w).digest('hex'))) found.push(`private word (sha256 ${createHash('sha256').update(w).digest('hex').slice(0, 8)}…)`);
  }
  for (const m of String(text).matchAll(/(?:\+31[\s-]?|\b0)6[\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{2}\b/g)) found.push(`phone number ${m[0].slice(0, 4)}…`);
  for (const m of String(text).matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) if (!ALLOWED_EMAILS.has(m[0].toLowerCase())) found.push(`e-mail address ${m[0].split('@')[1]}`);
  return found;
}
