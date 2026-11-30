// Client for the TaktX Assistant endpoint (same origin, /api/assistant/). Streams server-sent events
// over fetch so the request can be cancelled. Nothing is sent until the visitor submits a question.

const ENDPOINT = '/api/assistant';
const CHAT_KEY = 'taktx.chat';
const MAX_MESSAGES = 12;

export const chat = {
  load() { try { return JSON.parse(sessionStorage.getItem(CHAT_KEY)) ?? []; } catch { return []; } },
  save(list) { try { sessionStorage.setItem(CHAT_KEY, JSON.stringify(list.slice(-MAX_MESSAGES))); } catch { /* memory only */ } },
  clear() { try { sessionStorage.removeItem(CHAT_KEY); } catch { /* fine */ } },
};

let health = null;
/** Whether the assistant is configured on this server. Asked once per page, on the first question. */
export function available() {
  health ??= fetch(`${ENDPOINT}/health`, { headers: { accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : { available: false }))
    .catch(() => ({ available: false }));
  return health;
}
export const forgetHealth = () => { health = null; };

/**
 * @param {{question: string, lang: string, path: string, history: Array, signal: AbortSignal,
 *          on: (event: string, data: object) => void}} req
 */
export async function ask({ question, lang, path, history, signal, on, speak = false }) {
  const res = await fetch(`${ENDPOINT}/ask`, {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify({ question, lang, path, history, ...(speak ? { speak: true } : {}) }),
  });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => ({}));
    throw Object.assign(new Error(body.code ?? 'http'), { code: body.code ?? (res.status === 404 ? 'unavailable' : 'http'), status: res.status });
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const raw = buf.slice(0, i); buf = buf.slice(i + 2);
      let event = 'message'; let data = '';
      for (const l of raw.split('\n')) {
        if (l.startsWith('event:')) event = l.slice(6).trim();
        else if (l.startsWith('data:')) data += l.slice(5).trim();
      }
      try { on(event, data ? JSON.parse(data) : {}); } catch { /* ignore a malformed event */ }
    }
  }
}
