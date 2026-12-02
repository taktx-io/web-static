// Voice endpoints (follow-up brief §5, ADR 0008). Off unless VOICE_PROVIDER is `recogniser` (TaktX's
// own instances of Babbl's recogniser and Piper) or `mistral` (Voxtral) and its key is configured;
// the site then shows no microphone and the `voice` command says so honestly. Nothing is a
// stand-in: without a real recogniser there is no voice.
//
//   GET  /api/assistant/voice              → { stt, tts, sttLanguages, ttsLanguages, maxSeconds }
//   POST /api/assistant/voice/transcribe?lang=nl   body: PCM s16le mono 16 kHz → { text }
//        …&partial=1  the turn so far, while the visitor is still speaking (live text; own limits)
//        …&early=1    the turn at a pause that may be its end (transcribed ahead; the partial limits,
//                     since a speaker who pauses mid-sentence causes several)
//
// Answers are read aloud inside /api/assistant/ask (`speak: true`, voice/pipeline.mjs), so only the
// server's own answer text is ever spoken; there is no endpoint that speaks arbitrary text.
// Audio and text pass through memory only: never stored, never logged. Logs get route, status,
// code, duration and audio length.

import { json, sameSite, clientAddress, readBody } from '../http.mjs';
import { createRateLimiter } from '../limits.mjs';
import { createRecogniser, VoiceError, RATE } from './recogniser.mjs';
import { createPiper } from './tts.mjs';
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
      tts: Object.keys(M.ttsVoices).length ? createMistralTts({ baseUrl: M.baseUrl, apiKey: M.apiKey, model: M.ttsModel, voices: M.ttsVoices, rate: M.ttsRate, phonemeHints: M.phonemeHints, timeoutMs: V.timeoutMs }) : null,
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
  // Live transcription while the visitor speaks: about one partial per second of speech, so its own,
  // larger limits (ten times a turn's); they never count as turns. Partials are best-effort. Early
  // transcriptions (at every pause that might end the turn) count here too: a turn is counted once,
  // by its final transcription or its spoken answer, not once per pause.
  const partialRate = createRateLimiter({ perMinute: V.perMinute * 10, perDay: V.perDay * 10, globalPerMinute: V.globalPerMinute * 10, globalPerDay: V.globalPerDay * 10 });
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
    if (!caps().stt) return refuse(503, 'unavailable');
    if (overBudget()) return refuse(429, 'budget');
    if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); res.end(); done({ status: 405 }); return true; }
    if (!sameSite(req)) return refuse(403, 'origin');
    const limited = (kind === 'partial' ? partialRate : rate).take(clientAddress(req));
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
    const partial = url.searchParams.get('partial') === '1';
    const ahead = partial || url.searchParams.get('early') === '1';
    const done = (entry) => log({ route: partial ? 'voice-partial' : 'voice-transcribe', ms: Date.now() - started, ...entry });
    if (gate(req, res, done, ahead ? 'partial' : 'transcribe')) return;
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

  /**
   * Level 2: may this answer be spoken while it streams? Returns the TTS and a cost hook, or null.
   * Counts as one voice request for the visitor's limits.
   */
  function speech({ language, address }) {
    if (!caps().tts || !tts.stream || !tts.languages.includes(language) || overBudget()) return null;
    if (rate.take(address)) return null;
    return { tts, maxChars: V.maxSpeakChars, charge: (chars) => charge((chars / 1e6) * V.priceTtsPerMChars) };
  }

  const handle = async function handle(req, res, url) {
    if (url.pathname === '/api/assistant/voice') {
      if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }); return res.end(); }
      return json(res, 200, caps());
    }
    if (url.pathname === '/api/assistant/voice/transcribe') return transcribe(req, res, url);
    return json(res, 404, { code: 'not-found' });
  };
  handle.speech = speech;
  return handle;
}
