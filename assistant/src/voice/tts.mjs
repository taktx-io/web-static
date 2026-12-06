// Client for a Piper HTTP speech server (the TTS the Babbl voice stack uses, see
// babbl_pilot/brain/providers/speech_http.py): POST {text, voice, length_scale} → audio/wav.
// Run as a separate TaktX instance; only this Node service calls it.

import { VoiceError } from './recogniser.mjs';

const MAX_WAV_BYTES = 8 * 1024 * 1024;

/**
 * @param {{url: string, voices: Record<string,string>, lengthScale?: number, timeoutMs?: number, fetchImpl?: typeof fetch}} o
 */
export function createPiper({ url, voices, lengthScale = 1.0, timeoutMs = 20_000, fetchImpl = globalThis.fetch }) {
  const self = {
    languages: Object.keys(voices),
    /** @returns {Promise<Uint8Array>} a WAV file */
    async speak(text, { language, signal } = {}) {
      const voice = voices[language];
      if (!voice) throw new VoiceError('language');
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      const onAbort = () => ctl.abort();
      signal?.addEventListener('abort', onAbort);
      try {
        const res = await fetchImpl(url, {
          method: 'POST', signal: ctl.signal,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text, voice, length_scale: lengthScale }),
        });
        if (!res.ok) throw new VoiceError('tts');
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.length > MAX_WAV_BYTES || buf.length < 44 || String.fromCharCode(...buf.subarray(0, 4)) !== 'RIFF') throw new VoiceError('tts');
        return buf;
      } catch (e) {
        if (e instanceof VoiceError) throw e;
        throw new VoiceError(signal?.aborted ? 'cancelled' : ctl.signal.aborted ? 'timeout' : 'tts');
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      }
    },
    /** Piper does not stream: the whole sentence as one PCM chunk (same interface as Mistral's). */
    async stream(text, { language, signal, onPcm }) {
      const { pcm, rate } = wavToPcm(await self.speak(text, { language, signal }));
      onPcm(pcm, rate);
    },
  };
  return self;
}

/** The 16-bit PCM samples and rate of a WAV file (finds the data chunk). */
export function wavToPcm(wav) {
  const b = Buffer.from(wav.buffer, wav.byteOffset, wav.byteLength);
  if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF' || b.readUInt16LE(34) !== 16) throw new VoiceError('protocol');
  const rate = b.readUInt32LE(24);
  let off = 12;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4); const size = b.readUInt32LE(off + 4);
    if (id === 'data') { const data = b.subarray(off + 8, Math.min(b.length, off + 8 + size)); return { pcm: new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + (data.length & ~1))), rate }; }
    off += 8 + size + (size & 1);
  }
  throw new VoiceError('protocol');
}

/** Answer text as it should be spoken: no source markers, no URLs, no markdown, cut at a sentence. */
export function speakable(text, max = 1200) {
  let t = String(text)
    .replace(/\[\d+\]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > max) {
    const cut = t.slice(0, max);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    t = end > max / 2 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
  }
  return t;
}
