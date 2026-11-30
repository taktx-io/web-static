// Voice, the pure part (follow-up brief §5.2): one state machine for the whole voice flow, and the
// audio conversion. No DOM, no network: unit-tested in tests/unit/voice-core.test.mjs.
//
//   unavailable   the server offers no speech recognition (or the browser has no microphone API)
//   off           available, not in use
//   permission    asking the browser for the microphone
//   listening     recording (push-to-talk: until stop, Enter, or the time limit)
//   transcribing  the recording is with the recogniser
//   review        the transcript is at the prompt; the visitor corrects it and presses Enter
//   generating    the question is with the assistant
//   speaking      the answer is read aloud
//   error         the last step failed; the next action starts again
// `muted` is separate: it decides whether an answer is read aloud, whatever the state.

export const STATES = ['unavailable', 'off', 'permission', 'listening', 'transcribing', 'review', 'generating', 'speaking', 'error'];

const T = {
  unavailable: { caps: 'off' },
  off: { start: 'permission', unavailable: 'unavailable' },
  permission: { granted: 'listening', denied: 'error', cancel: 'off', off: 'off' },
  listening: { stop: 'transcribing', cancel: 'off', fail: 'error', off: 'off' },
  transcribing: { heard: 'review', nothing: 'error', fail: 'error', cancel: 'off', off: 'off' },
  review: { submit: 'generating', cancel: 'off', start: 'permission', off: 'off' },
  generating: { answered: 'off', speak: 'speaking', fail: 'off', cancel: 'off', start: 'permission', off: 'off' },
  speaking: { done: 'off', cancel: 'off', start: 'permission', off: 'off', mute: 'off' },
  error: { start: 'permission', cancel: 'off', off: 'off', unavailable: 'unavailable' },
};

/** @returns {{state: string, muted: boolean, send: (event: string) => boolean, on: (fn) => void}} */
export function createVoiceMachine({ available = false, muted = false } = {}) {
  let state = available ? 'off' : 'unavailable';
  const listeners = new Set();
  const m = {
    get state() { return state; },
    get muted() { return muted; },
    /** Applies an event; returns whether it changed anything. Unknown events in a state are ignored. */
    send(event) {
      if (event === 'mute' || event === 'unmute') {
        const was = muted; muted = event === 'mute';
        const to = event === 'mute' ? T[state]?.mute : undefined;
        if (to) state = to;
        if (was !== muted || to) { for (const fn of listeners) fn(state, event); return true; }
        return false;
      }
      if (event === 'caps-off') { state = 'unavailable'; for (const fn of listeners) fn(state, event); return true; }
      const to = T[state]?.[event];
      if (!to) return false;
      state = to;
      for (const fn of listeners) fn(state, event);
      return true;
    },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** Busy with the microphone or the recogniser. */
    get capturing() { return state === 'permission' || state === 'listening' || state === 'transcribing'; },
  };
  return m;
}

/**
 * Float32 chunks at `fromRate` → 16-bit PCM at `toRate` (mono), averaging the samples that fall in
 * each output sample (a simple low-pass that is enough for speech).
 */
export function toPcm16(chunks, fromRate, toRate = 16000) {
  const total = chunks.reduce((a, c) => a + c.length, 0);
  const ratio = fromRate / toRate;
  const outLen = Math.floor(total / ratio);
  const out = new Int16Array(outLen);
  let ci = 0, off = 0; // current chunk and offset in it
  let pos = 0;         // input position consumed
  for (let i = 0; i < outLen; i++) {
    const end = Math.round((i + 1) * ratio);
    let sum = 0, n = 0;
    while (pos < end && ci < chunks.length) {
      sum += chunks[ci][off]; n++; pos++; off++;
      if (off >= chunks[ci].length) { ci++; off = 0; }
    }
    const v = n ? Math.max(-1, Math.min(1, sum / n)) : 0;
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

/** The language to recognise: the page language if the server has it, else its first language. */
export const recogniseLanguage = (pageLang, languages) => (languages.includes(pageLang) ? pageLang : languages[0] ?? null);

/**
 * Level 2, the "speech synthesizer": how much of the answer to show while it is spoken.
 * Each segment is a sentence: text offsets [start, end), and once its audio is scheduled, the audio
 * clock times t0 (starts) and t1 (scheduled end so far); `done` when all its audio has arrived,
 * `failed` when it could not be spoken. Text of a segment is revealed in step with its audio; text
 * not yet announced stays hidden until speech is over (`final`), then everything shows.
 * @returns {number} characters of the answer to show
 */
export function revealCount({ segments, now, length, final = false, charSeconds = 0.065 }) {
  if (final) return length;
  let shown = 0;
  for (const s of segments) {
    if (s.failed) { shown = s.end; continue; }
    if (s.t0 == null || now < s.t0) return Math.max(shown, s.start);
    const est = Math.max(s.t1 - s.t0, s.done ? 0 : (s.end - s.start) * charSeconds);
    const p = est > 0 ? Math.min(1, (now - s.t0) / est) : 1;
    shown = s.start + Math.round((s.end - s.start) * p);
    if (p < 1) return shown;
  }
  return shown;
}

/** One block of a text level meter from an RMS level 0..1: ▁▂▃▄▅▆▇█ (space for silence). */
export const meterBlock = (rms) => (rms < 0.01 ? ' ' : '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(Math.sqrt(rms) * 12))]);
