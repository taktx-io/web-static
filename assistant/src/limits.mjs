// Rate limits, concurrency and the monthly spending ceiling. Visitors are told apart by a salted hash
// of their address that lives only in memory and changes every day; addresses are never stored.

import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function createRateLimiter({ perMinute, perDay, globalPerMinute, globalPerDay = Infinity, now = () => Date.now() }) {
  let salt = randomBytes(16); let saltDay = new Date(now()).toISOString().slice(0, 10);
  const visitors = new Map(); // key → timestamps
  const global = []; const globalDay = [];
  const keyOf = (address) => {
    const day = new Date(now()).toISOString().slice(0, 10);
    if (day !== saltDay) { salt = randomBytes(16); saltDay = day; visitors.clear(); }
    return createHash('sha256').update(salt).update(String(address)).digest('base64url').slice(0, 16);
  };
  return {
    /** @returns {null | 'visitor-minute' | 'visitor-day' | 'global' | 'global-day'} the limit that was hit */
    take(address) {
      const t = now();
      while (global.length && global[0] < t - 60_000) global.shift();
      while (globalDay.length && globalDay[0] < t - 86_400_000) globalDay.shift();
      const k = keyOf(address);
      const list = (visitors.get(k) ?? []).filter((x) => x > t - 86_400_000);
      if (list.filter((x) => x > t - 60_000).length >= perMinute) return 'visitor-minute';
      if (list.length >= perDay) return 'visitor-day';
      if (global.length >= globalPerMinute) return 'global';
      if (globalDay.length >= globalPerDay) return 'global-day';
      list.push(t); visitors.set(k, list); global.push(t); globalDay.push(t);
      return null;
    },
  };
}

/** Estimated spending per calendar month, from the token usage the provider reports. */
export function createBudget({ stateDir, monthlyBudget, priceInputPerM, priceOutputPerM, now = () => Date.now() }) {
  const file = join(stateDir, 'budget.json');
  const month = () => new Date(now()).toISOString().slice(0, 7);
  let state = { month: month(), spent: 0 };
  try { const s = JSON.parse(readFileSync(file, 'utf8')); if (s.month === state.month) state = s; } catch { /* first run */ }
  const save = () => { try { mkdirSync(stateDir, { recursive: true }); writeFileSync(file, JSON.stringify(state)); } catch { /* read-only: keep in memory */ } };
  const roll = () => { if (state.month !== month()) state = { month: month(), spent: 0 }; };
  return {
    exhausted() { roll(); return state.spent >= monthlyBudget; },
    /** @param {{in: number, out: number}} [price]  per million tokens, when this call used another model */
    add({ promptTokens = 0, completionTokens = 0 }, price = null) {
      roll();
      state.spent += (promptTokens * (price?.in ?? priceInputPerM) + completionTokens * (price?.out ?? priceOutputPerM)) / 1e6;
      save();
      return state.spent;
    },
    /** A cost estimated another way (voice: per audio minute or per character). */
    addCost(amount) { roll(); state.spent += Math.max(0, Number(amount) || 0); save(); return state.spent; },
    get spent() { roll(); return state.spent; },
  };
}
