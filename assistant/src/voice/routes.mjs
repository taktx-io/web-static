// Voice endpoints (follow-up brief §5, ADR 0008). Off unless VOICE_PROVIDER is `recogniser` (TaktX's
// own instances of Babbl's recogniser and Piper) or `mistral` (Voxtral) and its key is configured; the site then shows no microphone and the `voice`
// command says so honestly. Nothing is a stand-in: without a real recogniser there is no voice.
//
//   GET  /api/assistant/voice              → { stt, tts, sttLanguages, ttsLanguages, maxSeconds }
//   POST /api/assistant/voice/transcribe?lang=nl   body: PCM s16le mono 16 kHz → { text }
//   POST /api/assistant/voice/speak        { question, answer, sig, lang } → audio/wav
//
// `speak` reads aloud only answers this server signed (so it is no free text-to-speech service).
// Audio and text pass through memory only: never stored, never logged. Logs get route, status,
// code, duration and audio length.

import { json, sameSite, clientAddress, readBody, readJson } from '../http.mjs';
import { createRateLimiter } from '../limits.mjs';
import { normalizeQuestion } from '../guard.mjs';
import { createRecogniser, VoiceError, RATE } from './recogniser.mjs';
import { createPiper, speakable } from './tts.mjs';
import { createMistralStt, createMistralTts } from './mistral.mjs';

const MIN_BYTES = RATE * 2 * 0.3; // 0.3 s

/** The configured speech services: Babbl's recogniser + Piper, or Mistral Voxtral; null when off. */
export function voiceServices(config) {
  const V = config.voice;
  if (V.provider === 'recogniser' && V.recogniserUrl && V.recogniserKey) {
    return {
      kind: 'recogniser', paid: false,
      recogniser: createRecogniser({ url: V.recogniserUrl, key: V.recogniserKey, timeoutMs: V.timeoutMs }),
      tts: V.ttsUrl && Object.keys(V.ttsVoices).length ? createPiper({ url: V.ttsUrl, voices: V.ttsVoices, lengthScale: V.ttsLengthScale, timeoutMs: V.timeoutMs }) : null,
    };
  }
  const M = V.mistral;
  if (V.provider === 'mistral' && M.apiKey) {
    return {
      kind: 'mistral', paid: true,
      recogniser: createMistralStt({ baseUrl: M.baseUrl, apiKey: M.apiKey, model: M.sttModel, contextBias: M.contextBias, timeoutMs: V.timeoutMs }),
      tts: Object.keys(M.ttsVoices).length ? createMistralTts({ baseUrl: M.baseUrl, apiKey: M.apiKey, model: M.ttsModel, voices: M.ttsVoices, timeoutMs: V.timeoutMs }) : null,
    };
  }
  return { kind: 'off', paid: false, recogniser: null, tts: null };
}

export function createVoice({ config, signer, log = () => {}, assistantOn = () => true, budget = null, recogniser, tts, rate, paid }) {
  const V = config.voice;
  const services = recogniser || tts ? { paid: !!paid } : voiceServices(config);
  recogniser ??= services.recogniser ?? null;
  tts ??= services.tts ?? null;
  const charge = (amount) => { if ((paid ?? services.paid) && budget) budget.addCost(amount); };
  const overBudget = () => (paid ?? services.paid) && !!budget?.exhausted();
  rate ??= createRateLimiter({ perMinute: V.perMinute, perDay: V.perDay, globalPerMinute: V.globalPerMinute, globalPerDay: V.globalPerDay });
  let active = 0;
  const maxBytes = Math.round(Math.min(V.maxSeconds, 30) * RATE * 2);

  const caps = () => {
    const live = !!recogniser && assistantOn();
    return {
      stt: live, tts: live && !!tts,
      sttLanguages: live ? Object.keys(V.sttLocales) : [], ttsLanguages: live && tts ? tts.languages : [],
      maxSeconds: Math.min(V.maxSeconds, 30),
    };
  };

  // The checks every voice request passes, in order; returns the refusal or null.
  function gate(req, res, done, kind) {
    const refuse = (status, code) => { done({ status, code }); json(res, status, { code }); return true; };
    if (!caps().stt || (kind === 'speak' && !tts)) return refuse(503, 'unavailable');
    if (overBudget()) return refuse(429, 'budget');
    if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); res.end(); done({ status: 405 }); return true; }
    if (!sameSite(req)) return refuse(403, 'origin');
    const limited = rate.take(clientAddress(req));
    if (limited) return refuse(429, 'rate');
    if (active >= V.concurrent) return refuse(503, 'busy');
    return false;
  }

  const failure = (e) => {
    const code = e instanceof VoiceError ? e.code : 'voice';
    const status = { timeout: 504, language: 400, cancelled: 499 }[code] ?? 502;
    return { status, code: status === 502 ? 'voice' : code, detail: code };
  };

  async function transcribe(req, res, url) {
    const started = Date.now();
    const done = (entry) => log({ route: 'voice-transcribe', ms: Date.now() - started, ...entry });
    if (gate(req, res, done, 'transcribe')) return;
    if (!/^application\/octet-stream\b/i.test(req.headers['content-type'] ?? '')) { done({ status: 415, code: 'content-type' }); return json(res, 415, { code: 'content-type' }); }
    const language = V.sttLocales[url.searchParams.get('lang') ?? ''];
    if (!language || !Object.hasOwn(V.sttLocales, url.searchParams.get('lang'))) { done({ status: 400, code: 'language' }); return json(res, 400, { code: 'language' }); }
    if (Number(req.headers['content-length'] ?? 0) > maxBytes) { done({ status: 413, code: 'too-long' }); res.setHeader('connection', 'close'); return json(res, 413, { code: 'too-long', maxSeconds: caps().maxSeconds }); }
    active++;
    const ctl = new AbortController();
    const onClose = () => { if (!res.writableEnded) ctl.abort(); };
    res.on('close', onClose);
    try {
      let pcm;
      try { pcm = await readBody(req, maxBytes); } catch (e) { done({ status: 413, code: 'too-long' }); return json(res, 413, { code: 'too-long', maxSeconds: caps().maxSeconds }); }
      if (pcm.length < MIN_BYTES || pcm.length % 2) { done({ status: 400, code: 'too-short' }); return json(res, 400, { code: 'too-short' }); }
      const seconds = Math.round((pcm.length / (RATE * 2)) * 10) / 10;
      try {
        const text = (await recogniser.transcribe(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.length), { language, signal: ctl.signal }))
          .slice(0, config.limits.questionChars);
        charge((Math.max(seconds, 1) / 60) * V.priceSttPerMin);
        done({ status: 200, code: text ? 'ok' : 'empty', seconds });
        return json(res, 200, { text });
      } catch (e) {
        const f = failure(e);
        done({ status: f.status, code: f.detail, seconds });
        if (!res.writableEnded && f.status !== 499) json(res, f.status, { code: f.code });
      }
    } finally {
      active--;
      res.off('close', onClose);
    }
  }

  async function speak(req, res) {
    const started = Date.now();
    const done = (entry) => log({ route: 'voice-speak', ms: Date.now() - started, ...entry });
    if (gate(req, res, done, 'speak')) return;
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) { done({ status: 415, code: 'content-type' }); return json(res, 415, { code: 'content-type' }); }
    let body;
    try { body = await readJson(req, 16 * 1024); } catch (e) { done({ status: 400, code: e.code }); return json(res, e.code === 'too-large' ? 413 : 400, { code: e.code }); }
    const question = typeof body.question === 'string' ? normalizeQuestion(body.question) : '';
    if (!signer.check(question, body.answer, body.sig)) { done({ status: 403, code: 'unsigned' }); return json(res, 403, { code: 'unsigned' }); }
    const language = typeof body.lang === 'string' ? body.lang : '';
    if (!tts.languages.includes(language)) { done({ status: 400, code: 'language' }); return json(res, 400, { code: 'language' }); }
    const text = speakable(body.answer, V.maxSpeakChars);
    if (!text) { done({ status: 400, code: 'empty' }); return json(res, 400, { code: 'empty' }); }
    active++;
    const ctl = new AbortController();
    const onClose = () => { if (!res.writableEnded) ctl.abort(); };
    res.on('close', onClose);
    try {
      const wav = await tts.speak(text, { language, signal: ctl.signal });
      charge((text.length / 1e6) * V.priceTtsPerMChars);
      done({ status: 200, code: 'ok', chars: text.length });
      res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'cache-control': 'no-store' });
      res.end(wav);
    } catch (e) {
      const f = failure(e);
      done({ status: f.status, code: f.detail });
      if (!res.writableEnded && f.status !== 499) json(res, f.status, { code: f.code });
    } finally {
      active--;
      res.off('close', onClose);
    }
  }

  return async function handle(req, res, url) {
    if (url.pathname === '/api/assistant/voice') {
      if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }); return res.end(); }
      return json(res, 200, caps());
    }
    if (url.pathname === '/api/assistant/voice/transcribe') return transcribe(req, res, url);
    if (url.pathname === '/api/assistant/voice/speak') return speak(req, res);
    return json(res, 404, { code: 'not-found' });
  };
}
