// Mistral provider: chat completions with streaming and function calling, over plain fetch.
// The API key is sent only in the Authorization header of this request.

import { TOOLS } from '../actions.mjs';

/** Parse a server-sent-events body into JSON payloads; tolerant of "[DONE]" and partial lines. */
export async function* sseJson(body) {
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try { yield JSON.parse(data); } catch { /* ignore a malformed line */ }
    }
  }
}

/** Text of a delta's content: a string, or a list of parts (reasoning models). */
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((p) => p?.type === 'text').map((p) => p.text).join('') : '');

export function createMistral({ apiKey, model, url, fetchImpl = fetch }) {
  return {
    name: 'mistral', mock: false, model,
    /**
     * @param {{messages, maxTokens, signal, onText, onTool, tools?: boolean, model?: string}} req  tools: false sends none (the assignment match); model: another model for this request (MATCH_MODEL)
     * @returns {Promise<{promptTokens, completionTokens}>}
     */
    async stream({ messages, maxTokens, signal, onText, onTool, tools = true, model: requested }) {
      const res = await fetchImpl(url, {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', accept: 'text/event-stream', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model: requested || model, messages, stream: true, max_tokens: maxTokens, temperature: 0.2, ...(tools ? { tools: TOOLS, tool_choice: 'auto' } : {}), safe_prompt: true }),
      });
      if (!res.ok || !res.body) {
        const err = new Error(`provider status ${res.status}`); err.status = res.status; throw err;
      }
      const calls = new Map(); // index → { name, args }
      let usage = { promptTokens: 0, completionTokens: 0 };
      for await (const ev of sseJson(res.body)) {
        const choice = ev.choices?.[0];
        const delta = choice?.delta ?? {};
        const text = textOf(delta.content);
        if (text) onText(text);
        for (const [n, tc] of (delta.tool_calls ?? []).entries()) {
          const idx = tc.index ?? n;
          const cur = calls.get(idx) ?? { name: '', args: '' };
          if (tc.function?.name) cur.name = tc.function.name;
          const a = tc.function?.arguments;
          if (a !== undefined) cur.args += typeof a === 'string' ? a : JSON.stringify(a);
          calls.set(idx, cur);
        }
        if (ev.usage) usage = { promptTokens: ev.usage.prompt_tokens ?? 0, completionTokens: ev.usage.completion_tokens ?? 0 };
      }
      for (const c of calls.values()) if (c.name) onTool(c.name, c.args);
      return usage;
    },
  };
}
