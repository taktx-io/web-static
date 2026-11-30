// Voice through Mistral's hosted API (ADR 0008, option "mistral"): Voxtral transcription and
// Voxtral text-to-speech, with the same key as the text assistant. Only this Node service calls
// Mistral; the browser never sees the key.
//
// Transcription is the OpenAI-style multipart request `POST {base}/audio/transcriptions`
// {model, language, file} → {text}, as babbl-pilot already uses it against Mistral
// (babbl_pilot/brain/providers/speech_http.py, TranscriptionSTT).
//
// Speech: `POST {base}/audio/speech` {model, input, voice_id, response_format: "wav"} → JSON
// {audio_data: base64 WAV, 24 kHz} (verified against the API and the official SDK, mistralai 3.10.0,
// on 2026-11-30). Raw audio bytes are accepted too, in case the API changes.

import { VoiceError } from './recogniser.mjs';

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

/** 16-bit mono PCM → a WAV file. */
export function pcmToWav(pcm, rate = 16000) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVE', 8); head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.length)]);
}

async function call(fetchImpl, url, init, { timeoutMs, signal }) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const res = await fetchImpl(url, { ...init, signal: ctl.signal });
    if (res.status === 401 || res.status === 403) throw new VoiceError('auth');
    if (res.status === 429) throw new VoiceError('upstream-rate');
    if (!res.ok) throw new VoiceError('upstream');
    return res;
  } catch (e) {
    if (e instanceof VoiceError) throw e;
    throw new VoiceError(signal?.aborted ? 'cancelled' : ctl.signal.aborted ? 'timeout' : 'connect');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * @param {{baseUrl: string, apiKey: string, model: string, timeoutMs?: number, fetchImpl?: typeof fetch}} o
 */
export function createMistralStt({ baseUrl, apiKey, model, contextBias = [], timeoutMs = 20_000, fetchImpl = globalThis.fetch }) {
  const url = `${baseUrl.replace(/\/+$/, '')}/audio/transcriptions`;
  return {
    /** Same interface as the recogniser client: PCM in, final text out. `language` is e.g. "nl". */
    async transcribe(pcm, { language, rate = 16000, signal } = {}) {
      const form = new FormData();
      form.append('model', model);
      form.append('language', String(language).split('-')[0].toLowerCase());
      // Names the model should expect (verified 2026-11-30: "TaktX" instead of "Tactics").
      if (contextBias.length) form.append('context_bias', contextBias.join(','));
      form.append('file', new Blob([pcmToWav(pcm, rate)], { type: 'audio/wav' }), 'utterance.wav');
      const res = await call(fetchImpl, url, { method: 'POST', headers: { authorization: `Bearer ${apiKey}` }, body: form }, { timeoutMs, signal });
      let body;
      try { body = await res.json(); } catch { throw new VoiceError('protocol'); }
      if (typeof body?.text !== 'string') throw new VoiceError('protocol');
      return body.text.trim();
    },
  };
}

/**
 * @param {{baseUrl: string, apiKey: string, model: string, voices: Record<string,string>, timeoutMs?: number, fetchImpl?: typeof fetch}} o
 */
export function createMistralTts({ baseUrl, apiKey, model, voices, timeoutMs = 20_000, fetchImpl = globalThis.fetch }) {
  const url = `${baseUrl.replace(/\/+$/, '')}/audio/speech`;
  return {
    languages: Object.keys(voices),
    /** @returns {Promise<Uint8Array>} a WAV file */
    async speak(text, { language, signal } = {}) {
      const voice = voices[language];
      if (!voice) throw new VoiceError('language');
      const res = await call(fetchImpl, url, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', accept: 'audio/wav, application/json' },
        body: JSON.stringify({ model, input: text, voice_id: voice, response_format: 'wav' }),
      }, { timeoutMs, signal });
      let audio;
      if (/^application\/json/i.test(res.headers.get('content-type') ?? '')) {
        const body = await res.json().catch(() => null);
        const b64 = body?.audio_data ?? body?.audio ?? body?.data;
        if (typeof b64 !== 'string') throw new VoiceError('protocol');
        audio = new Uint8Array(Buffer.from(b64, 'base64'));
      } else {
        audio = new Uint8Array(await res.arrayBuffer());
      }
      if (audio.length > MAX_AUDIO_BYTES || audio.length < 44 || String.fromCharCode(...audio.subarray(0, 4)) !== 'RIFF') throw new VoiceError('protocol');
      return audio;
    },
  };
}
