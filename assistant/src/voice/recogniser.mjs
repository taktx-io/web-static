// Client for a speech recogniser that speaks the "recogniser wire" (version 1) over WebSocket:
// the protocol of the recogniser service in babbl-pilot (babbl_pilot/recogniser/wire.py), run as a
// separate TaktX instance with its own key (ADR 0008). One connection per utterance:
//
//   → (connect, Authorization: Bearer <key>)      ← ready {languages, models, speech}
//   → begin {language, rate, short}
//   → <binary PCM s16le mono> …                    ← partial {turn, text} (ignored here)
//   → end                                          ← final {turn, text}  |  error {turn, code}
//
// Only this Node service talks to the recogniser; the browser never sees its address or key.

export const BLOCK_BYTES = 16_000;      // 0.5 s at 16 kHz; the recogniser accepts up to 64 KiB
export const RATE = 16_000;

export class VoiceError extends Error {
  constructor(code) { super(code); this.code = code; }
}

/**
 * @param {{url: string, key: string, timeoutMs?: number, WebSocketImpl?: typeof WebSocket}} o
 */
export function createRecogniser({ url, key, timeoutMs = 20_000, WebSocketImpl = globalThis.WebSocket }) {
  return {
    /**
     * @param {Uint8Array} pcm     16-bit little-endian mono at `rate`
     * @returns {Promise<string>}  the final text ('' when nothing was heard)
     */
    transcribe(pcm, { language, rate = RATE, signal } = {}) {
      return new Promise((resolve, reject) => {
        let settled = false;
        let ws;
        const finish = (error, text) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          try { ws?.close(1000); } catch { /* already closed */ }
          if (error) reject(new VoiceError(error)); else resolve(text);
        };
        const onAbort = () => finish('cancelled');
        const timer = setTimeout(() => finish('timeout'), timeoutMs);
        if (signal?.aborted) return finish('cancelled');
        signal?.addEventListener('abort', onAbort);
        try {
          ws = new WebSocketImpl(url, { headers: { Authorization: `Bearer ${key}` } });
        } catch { return finish('connect'); }
        ws.binaryType = 'arraybuffer';
        let begun = false;
        ws.onmessage = (ev) => {
          if (typeof ev.data !== 'string') return;
          let m;
          try { m = JSON.parse(ev.data); } catch { return finish('protocol'); }
          if (m?.type === 'ready' && !begun) {
            if (!Array.isArray(m.languages) || !m.languages.includes(language)) return finish('language');
            begun = true;
            ws.send(JSON.stringify({ type: 'begin', language, rate, short: false }));
            for (let i = 0; i < pcm.length; i += BLOCK_BYTES) ws.send(pcm.subarray(i, Math.min(pcm.length, i + BLOCK_BYTES)));
            ws.send(JSON.stringify({ type: 'end' }));
          } else if (m?.type === 'final' && begun) {
            finish(null, typeof m.text === 'string' ? m.text.trim() : '');
          } else if (m?.type === 'error') {
            finish(m.code === 'language_unavailable' ? 'language' : m.code === 'no_utterance' ? 'protocol' : 'recogniser');
          }
        };
        ws.onerror = () => finish('connect');
        ws.onclose = (ev) => finish(ev.code === 4403 ? 'auth' : 'closed');
      });
    },
  };
}
