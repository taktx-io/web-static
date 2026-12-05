// The assistant endpoint (same origin as the site, behind the proxy):
//   GET  /api/assistant/health  → { available, provider, mock }
//   POST /api/assistant/ask     → text/event-stream of: meta, delta, cue, action, done | error
//   GET  /api/assistant/voice   → what speech input/output this server offers (voice/routes.mjs)
//   POST /api/assistant/voice/transcribe; with `speak: true` an answer is also streamed as audio
//   POST /api/assistant/match   → whether and where TaktX fits an assignment description (match.mjs)
// The request carries the question, the page language and path, and a short history; the answer is
// grounded in retrieved public passages. Nothing of the conversation is stored or logged.

import { detectLang, LANGS } from './knowledge.mjs';
import { validateAction, createToolLineFilter } from './actions.mjs';
import { buildMessages, trimHistory } from './prompt.mjs';
import { normalizeQuestion, screen, refusal, createOutputGuard, createSigner } from './guard.mjs';
import { createRateLimiter } from './limits.mjs';
import { json, sameSite, clientAddress, readJson as readJsonBody } from './http.mjs';
import { createVoice } from './voice/routes.mjs';
import { createSpeechPipeline } from './voice/pipeline.mjs';
import { createMatch } from './match.mjs';
import { selectSources } from './entities.mjs';
import { offerItems, defaultScene, carriedScene, createCueFilter, stagePrompt, MARK } from './stage.mjs';

const MAX_BODY = 16 * 1024;
const readJson = (req) => readJsonBody(req, MAX_BODY);

/**
 * @param {object} o
 * @param {ReturnType<import('./config.mjs').loadConfig>} o.config
 * @param {Record<string, {index, docs, dirs}>} o.knowledge
 * @param {{name, mock, stream}|null} o.provider     null when the assistant is off
 * @param {{take}} o.rate
 * @param {{exhausted, add}} o.budget
 * @param {(entry: object) => void} [o.log]          gets only outcome, timing and token counts
 */
export function createApp({ config, knowledge, provider, rate, matchRate, budget, log = () => {}, signer = createSigner(), voice: voiceDeps = {} }) {
  let active = 0;
  let warnedMonth = '';
  const L = config.limits;

  async function ask(req, res) {
    const started = Date.now();
    const done = (entry) => log({ route: 'ask', ms: Date.now() - started, ...entry });
    if (!provider) { done({ status: 503, code: 'unavailable' }); return json(res, 503, { code: 'unavailable' }); }
    // Only this site's own pages may call the assistant from a browser: a cross-site request (another
    // website using it as a free AI) is refused. Scripts without an Origin still meet the limits.
    if (!sameSite(req)) { done({ status: 403, code: 'origin' }); return json(res, 403, { code: 'origin' }); }
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) { done({ status: 415, code: 'content-type' }); return json(res, 415, { code: 'content-type' }); }
    let body;
    try { body = await readJson(req); } catch (e) { done({ status: 400, code: e.code }); return json(res, e.code === 'too-large' ? 413 : 400, { code: e.code }); }
    const question = typeof body.question === 'string' ? normalizeQuestion(body.question) : '';
    if (!question) { done({ status: 400, code: 'empty' }); return json(res, 400, { code: 'empty' }); }
    if (question.length > L.questionChars) { done({ status: 400, code: 'too-long' }); return json(res, 400, { code: 'too-long', max: L.questionChars }); }
    if (budget.exhausted()) { done({ status: 429, code: 'budget' }); return json(res, 429, { code: 'budget' }); }
    const address = clientAddress(req);
    const limited = rate.take(address);
    if (limited) { done({ status: 429, code: 'rate', limit: limited }); return json(res, 429, { code: 'rate', limit: limited }); }
    if (active >= L.concurrent) { done({ status: 503, code: 'busy' }); return json(res, 503, { code: 'busy' }); }

    const pageLang = LANGS.includes(body.lang) ? body.lang : 'nl';
    const lang = detectLang(question, pageLang);
    const k = knowledge[lang];
    const path = typeof body.path === 'string' && k.docs.has(body.path) ? body.path : 'README.md';
    const history = trimHistory(signer.verified(body.history), { turns: L.historyTurns, chars: L.historyChars });

    // Obvious attempts at instructions, secrets, jailbreaks or system access: a rule-based refusal,
    // clearly labelled as such, without calling the model.
    const screened = screen(question);
    if (screened) {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' });
      const text = refusal(lang);
      res.write(`event: meta\ndata: ${JSON.stringify({ lang, provider: 'rules', mock: false, guard: screened, sources: [] })}\n\n`);
      res.write(`event: delta\ndata: ${JSON.stringify({ t: text })}\n\n`);
      res.write(`event: done\ndata: ${JSON.stringify({ sig: signer.sign(question, text) })}\n\n`);
      res.end();
      done({ status: 200, code: 'screened', reason: screened });
      return;
    }
    // Retrieval uses the question plus the previous question, so follow-ups ("and Rabobank?") work.
    const lastUser = [...history].reverse().find((m) => m.role === 'user')?.content ?? '';
    // The help page is about the terminal itself: it only counts for questions about the terminal
    // (its example questions would otherwise win every question they resemble).
    const aboutTerminal = /\b(command\w*|commando\w*|terminal|help|ls|cat|grep|mode|play\w*|games?|spel\w*|speel\w*|degauss|bang|klap|voice|spraak|easter)\b/i.test(question);
    // Named products, clients or Eric's view come first. Without a name, the topic the stage is on
    // (sent back by the browser, checked against the catalogue) or the one named in the previous
    // question carries over: "how does it work technically?" stays about Babbl.
    const named = k.entities?.find(question) ?? [];
    const topic = typeof body.topic === 'string' && k.entities?.has(body.topic) ? body.topic : null;
    // A question about the terminal itself (help, commands, games) does not inherit a topic.
    const pins = named.length ? named : aboutTerminal ? [] : topic ? [topic] : (k.entities?.find(lastUser) ?? []);
    const sources = selectSources(k.index, `${question} ${lastUser}`, { pins, limit: L.sources, boostPath: path, weights: aboutTerminal ? {} : { 'help.md': 0.05 } });
    const seen = new Set();
    const sourceList = sources.map((s, i) => ({ n: i + 1, path: s.path, title: s.title, url: k.docs.get(s.path)?.url ?? s.url }))
      .filter((s) => (seen.has(s.path) ? false : seen.add(s.path)));

    active++;
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no', connection: 'keep-alive' });
    const send = (event, data) => { if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
    // Level 2 voice: a spoken question's answer is read aloud while it streams (voice/pipeline.mjs).
    const speech = body.speak === true ? voice.speech({ language: lang, address }) : null;
    // The stage (ADR 0010): the items this question may show, and a default scene the server picks.
    const offered = k.stage ? offerItems(k.stage, { pins, sources: sourceList }) : [];
    // A follow-up on the same topic keeps the stage and builds on it; anything else starts anew.
    const carried = carriedScene(body.stage, offered, pins);
    const scene = carried.length ? carried : defaultScene(offered, pins, sourceList);
    send('meta', { lang, provider: provider.name, mock: provider.mock, sources: sourceList, topic: pins[0] ?? null, scene, ...(carried.length ? { carried: true } : {}), ...(body.speak === true ? { speech: !!speech } : {}) });
    const speechCtl = new AbortController();
    const pipeline = speech ? createSpeechPipeline({ tts: speech.tts, language: lang, send, signal: speechCtl.signal, maxChars: speech.maxChars, charge: speech.charge }) : null;

    const ctl = new AbortController();
    let finished = false; let timedOut = false;
    const onClose = () => { if (!finished) ctl.abort(); speechCtl.abort(); };
    res.on('close', onClose);
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, L.timeoutMs);
    const catalogue = k;
    const actions = [];
    let outChars = 0;
    const guard = createOutputGuard((t) => { outChars += t.length; send('delta', { t }); pipeline?.push(t); });
    // Cue lines come out before the output guard; their positions are in the text the visitor gets.
    let blocked = false;
    const cues = createCueFilter({ offered, emit: (t) => { if (!blocked && !guard.feed(t)) { blocked = true; ctl.abort(); } }, cue: (c) => send('cue', c) });
    const suggest = (name, args) => {
      const a = validateAction(name, args, catalogue);
      if (a && !actions.some((x) => x.name === a.name && x.path === a.path) && actions.length < 3) { actions.push(a); send('action', a); }
    };
    // A tool name written as a line of text becomes the suggestion it names (checked the same way).
    const toolLines = createToolLineFilter({ emit: (t) => cues.feed(t), tool: suggest, mark: MARK, transparent: (l) => l.trimStart().startsWith(MARK) });
    try {
      const usage = await provider.stream({
        messages: buildMessages({ lang, path, sources, history, question, spoken: !!speech, stage: stagePrompt({ offered, scene, carried: carried.length > 0 }) }),
        maxTokens: speech ? Math.min(L.answerTokens, 160) : L.answerTokens, signal: ctl.signal, sources, lang, stage: { offered, scene },
        onText: (t) => toolLines.feed(t),
        onTool: suggest,
      });
      const spent = budget.add(usage ?? {});
      if (spent >= config.monthlyBudget * 0.8 && warnedMonth !== new Date().toISOString().slice(0, 7)) {
        warnedMonth = new Date().toISOString().slice(0, 7);
        log({ warn: 'assistant spending passed 80% of MONTHLY_BUDGET', spent: Number(spent.toFixed(4)), budget: config.monthlyBudget });
      }
      finished = true;
      toolLines.end();
      cues.end();
      guard.end();
      send('done', { sig: signer.sign(question, guard.text) });
      clearTimeout(timer);
      if (pipeline) { const t = setTimeout(() => speechCtl.abort(), 60_000); await pipeline.end(); clearTimeout(t); }
      done({ status: 200, code: 'ok', in: usage?.promptTokens ?? 0, out: usage?.completionTokens ?? 0, chars: outChars, cues: cues.count, ...(pipeline ? { spoken: true } : {}) });
    } catch (e) {
      finished = true;
      speechCtl.abort();
      if (pipeline) await pipeline.end();
      if (guard.leaked) { send('error', { code: 'filtered' }); done({ status: 200, code: 'filtered' }); }
      else if (e?.name === 'AbortError' && !timedOut) { done({ status: 499, code: 'cancelled' }); }
      else {
        const code = timedOut ? 'timeout' : 'provider';
        send('error', { code });
        done({ status: 502, code, upstream: e?.status });
      }
    } finally {
      clearTimeout(timer);
      active--;
      res.off('close', onClose);
      res.end();
    }
  }

  const M = config.match;
  const match = createMatch({ config, knowledge, provider, budget, log,
    rate: matchRate ?? createRateLimiter({ perMinute: M.perMinute, perDay: M.perDay, globalPerMinute: M.globalPerMinute, globalPerDay: M.globalPerDay }) });

  const voice = createVoice({ config, signer, log, budget, assistantOn: () => !!provider && !budget.exhausted(), ...voiceDeps });

  return async function handle(req, res) {
    const url = new URL(req.url, 'http://local');
    if (url.pathname === '/api/assistant/health' && req.method === 'GET') {
      return json(res, 200, { available: !!provider && !budget.exhausted(), provider: provider?.name ?? 'off', mock: !!provider?.mock });
    }
    if (url.pathname === '/api/assistant/voice' || url.pathname.startsWith('/api/assistant/voice/')) return voice(req, res, url);
    if (url.pathname === '/api/assistant/match') {
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); return res.end(); }
      return match(req, res);
    }
    if (url.pathname === '/api/assistant/ask') {
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); return res.end(); }
      return ask(req, res);
    }
    json(res, 404, { code: 'not-found' });
  };
}
