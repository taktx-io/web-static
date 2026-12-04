// Level 2 of docs/briefs/voxtral-conversational-ai.md: the answer is spoken while it streams.
// The answer text the visitor receives (after the output guard) is cut into sentences; each is sent
// to TTS as soon as it is complete, at most two at a time, and the audio is passed on in order.
// Events (written into the same SSE stream as the text):
//   say          {seq, start, end}    the sentence answer[start, end) is about to be spoken
//   audio        {seq, pcm, rate}     base64 PCM, 16-bit little-endian mono
//   audio-end    {seq, failed?}
//   speech-done  {truncated?}
// Only the server's own, guarded answer text is ever spoken.

import { speakable } from './tts.mjs';

const MIN_CHARS = 24;   // merge very short sentences into the next one
const FIRST_MIN_CHARS = 40; // a first piece cut at a comma is at least this long
const MAX_CHARS = 280;  // cut a run-on sentence at a comma or a space
const IN_FLIGHT = 2;

/** Complete sentences in `text` from `from`: [{start, end}] and the offset where the rest begins. */
export function splitSentences(text, from = 0, { final = false, first = false } = {}) {
  const out = []; let start = from;
  // The very first piece may end at a comma too, so the voice can start sooner.
  const re = first ? /[.!?…:;,](?=\s)|\n+/g : /[.!?…:;](?=\s)|\n+/g;
  re.lastIndex = from;
  let m;
  while ((m = re.exec(text))) {
    let end = m.index + m[0].length;
    if (end - start < (first && m[0] === ',' ? FIRST_MIN_CHARS : MIN_CHARS)) continue;
    while (end < text.length && /\s/.test(text[end])) end++;
    out.push({ start, end }); start = end;
    if (first) { const more = splitSentences(text, end, { final }); return { sentences: [{ start: from, end }, ...more.sentences], rest: more.rest }; }
  }
  while (text.length - start > MAX_CHARS) {
    const slice = text.slice(start, start + MAX_CHARS);
    const cut = Math.max(slice.lastIndexOf(', '), slice.lastIndexOf(' '));
    const end = start + (cut > MAX_CHARS / 2 ? cut + 1 : MAX_CHARS);
    out.push({ start, end }); start = end;
  }
  if (final && text.slice(start).trim()) { out.push({ start, end: text.length }); start = text.length; }
  return { sentences: out, rest: start };
}

/**
 * @param {{tts: {stream: Function}, language: string, send: (event, data) => void, signal: AbortSignal,
 *          maxChars?: number, charge?: (chars: number) => void}} o
 */
export function createSpeechPipeline({ tts, language, send, signal, maxChars = 1200, charge = () => {} }) {
  let text = ''; let consumed = 0; let spoken = 0; let seq = 0; let truncated = false;
  const queue = []; // {seq, start, end, chunks: [], done: false, failed: false, running: false}
  let head = 0; let active = 0; let closing = false;
  let finish; const finished = new Promise((r) => { finish = r; });

  function flushHead() {
    while (head < queue.length) {
      const s = queue[head];
      if (!s.announced) { send('say', { seq: s.seq, start: s.start, end: s.end }); s.announced = true; }
      while (s.chunks.length) send('audio', s.chunks.shift());
      if (!s.done) return;
      send('audio-end', s.failed ? { seq: s.seq, failed: true } : { seq: s.seq });
      head++;
    }
    if (closing && active === 0 && head === queue.length) { send('speech-done', truncated ? { truncated: true } : {}); finish(); }
  }

  function pump() {
    for (const s of queue) {
      if (active >= IN_FLIGHT) break;
      if (s.running || s.done) continue;
      s.running = true; active++;
      const words = speakable(text.slice(s.start, s.end), MAX_CHARS * 2);
      const run = words && !signal?.aborted
        ? tts.stream(words, { language, signal, onPcm: (pcm, rate) => { s.chunks.push({ seq: s.seq, pcm: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64'), rate }); if (queue[head] === s) flushHead(); } })
          .then(() => charge(words.length))
        : Promise.resolve();
      run.catch(() => { s.failed = true; })
        .finally(() => { s.done = true; active--; flushHead(); pump(); });
    }
  }

  function take(final) {
    const { sentences, rest } = splitSentences(text, consumed, { final, first: seq === 0 });
    consumed = rest;
    for (const { start, end } of sentences) {
      if (truncated) break;
      if (spoken + (end - start) > maxChars && spoken > 0) { truncated = true; break; }
      spoken += end - start;
      queue.push({ seq: seq++, start, end, chunks: [], done: false, failed: false, running: false, announced: false });
    }
    pump();
    flushHead();
  }

  return {
    /** More answer text, exactly as the visitor receives it. */
    push(t) { if (!closing) { text += t; take(false); } },
    /** The answer is complete (or stopped): speak the rest, then end. Resolves when all audio is sent. */
    end() { if (!closing) { take(true); closing = true; flushHead(); } return finished; },
  };
}
