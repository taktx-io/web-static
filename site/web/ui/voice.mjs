// Voice in the browser (follow-up brief §5): a hands-free conversation with the TaktX Assistant in
// the same terminal. Everything goes through one state machine (voice-core.mjs). The microphone is
// only asked for after the visitor clicks mic or types `voice on`. A short pause ends a turn
// (detected here, on the microphone level); the turn is transcribed and asked as a question
// (`ask …`, shown in the transcript like a typed one, never run as a command); the answer is spoken
// while it streams; then the microphone listens again. A long silence pauses the conversation; Esc,
// stop or `voice off` ends it. Talking over the answer interrupts it (barge-in, below).
// Audio goes to this site's own endpoint (/api/assistant/voice/), never to a third party from the
// browser; no keys or service addresses are in this bundle.

import { createVoiceMachine, createEndpointer, toPcm16, recogniseLanguage, revealCount, meterBlock } from './voice-core.mjs';
import { msg } from '../engine/messages.mjs';

const ENDPOINT = '/api/assistant/voice';
const MUTE_KEY = 'taktx.voice.muted';
const CAPS_KEY = 'taktx.voice.caps';
const HINT_KEY = 'taktx.voice.hinted';
const HEDGE_MS = 1200;

/** The first successful result of `first` or, if it takes longer than `after` ms, of a backup. */
function firstGood(first, backup, after) {
  return new Promise((resolve) => {
    let pending = 1; let last = null; let done = false;
    const take = (r) => {
      if (done) return;
      if (r.ok) { done = true; resolve(r); return; }
      last = r; if (--pending === 0) { done = true; resolve(last); }
    };
    first.then(take);
    setTimeout(() => { if (!done) { pending++; backup().then(take); } }, after);
  });
}

export function createVoice({ lang, input, say, resetStatus, onQuestion = () => {}, onChange = () => {}, timing = {} }) {
  const mic = document.querySelector('.mic');
  const audioBtn = document.querySelector('.voice-audio');
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* default */ }
  const m = createVoiceMachine({ available: false, muted });
  let caps = { stt: false, tts: false, sttLanguages: [], ttsLanguages: [], maxSeconds: 20 };
  let capsReady = null;
  let rec = null;        // the open microphone during a conversation: { stream, ctx, proc, src }
  let turn = null;       // the turn being heard: { chunks, endpointer, preroll, levels }
  let playing = null;    // the speech session that is playing
  let enabled = false;   // voice mode: the visitor started it (mic or voice on)
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('taktx.voice') : null;
  const hasMicApi = !!navigator.mediaDevices?.getUserMedia && !!(window.AudioContext || window.webkitAudioContext);

  function loadCaps() {
    // One small GET per tab (cached ten minutes): what the server offers. No visitor data is sent.
    let cached = null;
    try { const c = JSON.parse(sessionStorage.getItem(CAPS_KEY)); if (c && Date.now() - c.at < 600_000) cached = c.caps; } catch { /* none */ }
    capsReady ??= (cached ? Promise.resolve(cached) : fetch(ENDPOINT, { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((c) => { try { sessionStorage.setItem(CAPS_KEY, JSON.stringify({ at: Date.now(), caps: c })); } catch { /* memory only */ } return c; }))
      .then((c) => {
        if (c && typeof c === 'object') caps = { ...caps, ...c };
        if (caps.stt && hasMicApi) m.send('caps'); else m.send('caps-off');
        return caps;
      });
    return capsReady;
  }

  // ----- UI -----
  // Once the server says voice works: the prompt and the hint under it say you can talk, and the
  // button glows a few times (once per tab, not with reduced motion). Nothing else changes.
  let announced = false;
  function announceVoice() {
    if (announced) return;
    announced = true;
    document.documentElement.classList.add('voice-ready');
    if (input?.dataset.voicePlaceholder) input.placeholder = input.dataset.voicePlaceholder;
    if (document.getElementById('status')?.dataset.idle) resetStatus();
    let seen = false;
    try { seen = sessionStorage.getItem(HINT_KEY) === '1'; sessionStorage.setItem(HINT_KEY, '1'); } catch { /* glow anyway */ }
    if (!seen && mic) { mic.classList.add('hint'); mic.addEventListener('animationend', () => mic.classList.remove('hint'), { once: true }); }
  }
  function render() {
    const s = m.state;
    if (mic) {
      mic.hidden = s === 'unavailable';
      const busy = s === 'listening' || s === 'speaking';
      const label = mic.querySelector('.mic-label') ?? mic;
      label.textContent = s === 'listening' || s === 'speaking' ? '■ stop' : s === 'transcribing' || s === 'permission' ? '…' : mic.dataset.talk || 'mic';
      if (s !== 'unavailable') announceVoice();
      mic.setAttribute('aria-pressed', String(busy));
      mic.classList.toggle('on', busy);
      mic.setAttribute('aria-label', busy ? mic.dataset.stop : mic.dataset.label);
      mic.title = mic.getAttribute('aria-label');
    }
    if (audioBtn) {
      audioBtn.hidden = !(enabled && caps.tts);
      audioBtn.classList.toggle('show', s === 'speaking' || m.muted); // only while it speaks, or to unmute
      audioBtn.setAttribute('aria-pressed', String(!m.muted));
      audioBtn.textContent = m.muted ? audioBtn.dataset.off : audioBtn.dataset.on;
    }
    document.documentElement.classList.toggle('voice-listening', s === 'listening');
    onChange(s);
  }
  m.on(render);

  // ----- the conversation: microphone open, one turn at a time -----
  m.on((state) => {
    if (state === 'listening') beginTurn();
    else turn = null;
    if (!m.conversing) closeMic();
  });

  async function start() {
    await loadCaps();
    if (m.state === 'unavailable') { say(msg(lang, hasMicApi ? 'voiceUnavailable' : 'voiceNoMic')); return false; }
    stopAudio();
    if (!m.send('start')) return false;
    enabled = true;
    say(msg(lang, 'voicePermission'));
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      m.send('denied');
      say(msg(lang, 'voiceDenied'), 'error');
      return false;
    }
    if (m.state !== 'permission') { stream.getTracks().forEach((t) => t.stop()); return false; } // cancelled meanwhile
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const src = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(2048, 1, 1);
    proc.onaudioprocess = (e) => hear(e.inputBuffer.getChannelData(0), ctx.sampleRate);
    src.connect(proc); proc.connect(ctx.destination); // silent output; needed for processing to run
    rec = { stream, ctx, proc, src };
    m.send('granted');
    input.focus({ preventScroll: true });
    return true;
  }

  function beginTurn() {
    turn = { chunks: [], endpointer: createEndpointer({ maxMs: caps.maxSeconds * 1000, ...timing }), levels: [],
      lastPartial: 0, partialBusy: false, shownSeq: 0, seq: 0, eager: null, ctl: new AbortController() };
    say(msg(lang, 'voiceListening', { meter: '' }), 'listening');
  }

  // Every block of microphone audio: kept only while a turn is being heard.
  function hear(block, rate) {
    if (m.state === 'speaking') { overhear(block, rate); return; }
    if (m.state !== 'listening' || !turn) return;
    const copy = new Float32Array(block);
    let sum = 0; for (const v of copy) sum += v * v;
    const rms = Math.sqrt(sum / copy.length);
    lastFloor = turn.endpointer.floor ?? lastFloor;
    turn.chunks.push(copy);
    turn.rate = rate;
    const ev = turn.endpointer.feed(rms, (copy.length / rate) * 1000);
    // keep ~0.3 s before speech starts; drop older silence
    if (turn.endpointer.startedAt === null && turn.chunks.length > Math.ceil((0.3 * rate) / copy.length)) turn.chunks.shift();
    turn.levels.push(meterBlock(rms)); if (turn.levels.length > 8) turn.levels.shift();
    say(msg(lang, 'voiceListening', { meter: turn.levels.join('') }), 'listening');
    if (ev === 'end') { endTurn(); return; }
    if (ev === 'timeout') { m.send('pause'); say(msg(lang, 'voicePaused')); return; }
    // Probably done: transcribe the turn now, so the answer can start the moment the pause is long enough.
    if (ev === 'pause') turn.eager = { n: turn.chunks.length, result: transcribe(turn, { partial: false, early: true }) };
    if (ev === 'resume') turn.eager = null; // still talking: that early transcription is not the turn
    // Live text while speaking: the turn so far, about once a second.
    const now = performance.now();
    if (turn.endpointer.startedAt !== null && !turn.eager && !turn.partialBusy && now - turn.lastPartial > 1000) {
      turn.lastPartial = now; turn.partialBusy = true;
      const t = turn; const seq = ++t.seq;
      transcribe(t, { partial: true }).then((r) => {
        t.partialBusy = false;
        if (r.ok && r.text && turn === t && m.state === 'listening' && seq > t.shownSeq) { t.shownSeq = seq; showLive(r.text); }
      });
    }
  }

  // ----- barge-in: talking over the answer interrupts it -----
  // While the answer is spoken the microphone still listens (echo cancellation is on). Speech well
  // above the background first lowers the voice; if it goes on for ~0.45 s the answer stops and the
  // visitor's turn begins, with what they already said. An echo of the voice fades once it is lowered,
  // and the voice comes back up. To be checked on real devices (speakers, laptops, phones).
  let lastFloor = 0.004;
  let barge = null; // { loudMs, quietMs, chunks, ducked }
  const BARGE = { level: 0.05, factor: 6, duckMs: 120, interruptMs: 450, prerollS: 0.8, ...(timing.barge ?? {}) };
  function overhear(block, rate) {
    if (timing.bargeIn === false || !playing?.audible) { barge = null; return; }
    const copy = new Float32Array(block);
    let sum = 0; for (const v of copy) sum += v * v;
    const rms = Math.sqrt(sum / copy.length);
    const ms = (copy.length / rate) * 1000;
    barge ??= { loudMs: 0, quietMs: 0, chunks: [], ducked: false };
    barge.chunks.push(copy);
    if (barge.chunks.length > Math.ceil((BARGE.prerollS * rate) / copy.length)) barge.chunks.shift();
    if (rms > Math.max(BARGE.level, lastFloor * BARGE.factor)) { barge.loudMs += ms; barge.quietMs = 0; }
    else { barge.quietMs += ms; if (barge.quietMs > 250) barge.loudMs = 0; }
    if (barge.loudMs >= BARGE.duckMs && !barge.ducked) { barge.ducked = true; playing.duck(true); }
    if (barge.ducked && barge.loudMs === 0) { barge.ducked = false; playing.duck(false); }
    if (barge.loudMs >= BARGE.interruptMs) {
      const heard = barge.chunks; barge = null;
      stopAudio(); // speaking → listening: a new turn begins
      if (m.state === 'listening' && turn) {
        for (const c of heard) {
          let q = 0; for (const v of c) q += v * v;
          turn.chunks.push(c); turn.rate = rate;
          turn.endpointer.feed(Math.sqrt(q / c.length), (c.length / rate) * 1000);
        }
      }
    }
  }

  /** The turn so far → text. Never throws: { ok, status, code, text }. */
  async function transcribe(t, { partial, early = false }) {
    const pcm = toPcm16(t.chunks, t.rate);
    if (pcm.length < 16000 * 0.3) return { ok: true, text: '' };
    const language = recogniseLanguage(lang, caps.sttLanguages);
    try {
      const res = await fetch(`${ENDPOINT}/transcribe?lang=${encodeURIComponent(language)}${partial ? '&partial=1' : ''}${early ? '&early=1' : ''}`, {
        method: 'POST', signal: t.ctl.signal, headers: { 'content-type': 'application/octet-stream' }, body: pcm.buffer,
      });
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, code: body.code, text: String(body.text ?? '').trim() };
    } catch (e) {
      return { ok: false, status: 0, code: e?.name === 'AbortError' ? 'aborted' : 'network', text: '' };
    }
  }

  // The live transcript types itself into the prompt (the terminal's own line), dimmed until asked.
  function showLive(text) {
    input.value = text;
    input.classList.add('voice-live');
    input.setSelectionRange(text.length, text.length);
    input.dispatchEvent(new Event('caretmove'));
  }
  function clearLive() {
    if (!input.classList.contains('voice-live')) return;
    input.classList.remove('voice-live');
    input.value = '';
  }
  input.addEventListener('input', () => input.classList.remove('voice-live')); // the visitor typed: it is theirs now

  function closeMic() {
    if (!rec) return;
    const r = rec; rec = null;
    try { r.proc.disconnect(); r.src.disconnect(); } catch { /* fine */ }
    r.stream.getTracks().forEach((t) => t.stop());
    r.ctx.close().catch(() => {});
  }

  /** The turn is over (a pause, Enter or the stop button): transcribe it (or use the early result) and ask. */
  async function endTurn() {
    if (m.state !== 'listening' || !turn) return;
    const t = turn;
    m.send('stop');
    say(msg(lang, 'voiceTranscribing'));
    if (t.endpointer.startedAt === null || !t.rate) { clearLive(); m.send('nothing'); return; }
    // The early transcription counts if nothing loud came after it (the endpointer would have said 'resume').
    // Transcription time varies (measured 0.3–4.4 s for the same length): if it is slow, a second
    // request is sent as a backup and the first good answer wins.
    const first = t.eager ? t.eager.result : transcribe(t, { partial: false });
    const r = await firstGood(first, () => transcribe(t, { partial: true }), HEDGE_MS);
    if (m.state !== 'transcribing') return;
    clearLive();
    if (!r.ok) {
      if (r.code === 'aborted') return;
      m.send('fail'); say(msg(lang, r.status === 429 || r.code === 'busy' ? 'voiceBusy' : 'voiceFailed'), 'error');
      if (r.status === 503 && r.code === 'unavailable') m.send('caps-off');
      return;
    }
    if (!r.text) { m.send('nothing'); return; }
    m.send('send');
    onQuestion(r.text);
  }

  function cancel({ quiet = false } = {}) {
    const was = m.conversing;
    turn?.ctl.abort();
    clearLive();
    stopAudio();
    if (m.send('cancel') && !quiet && was) say(msg(lang, 'voiceCancelled'));
    closeMic();
  }

  // ----- reading aloud: level 2, spoken while it streams -----
  // The server sends the answer's audio sentence by sentence in the same stream as the text
  // (events say / audio / audio-end / speech-done); this plays it gap-free and tells the terminal
  // how much text to show, so the words appear as they are spoken.
  function stopAudio() {
    if (!playing) return;
    const p = playing; playing = null;
    p.stop();
    if (m.state === 'speaking') { m.send('done'); resetStatus(); }
  }

  function createSpeech() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx(); // made right after the visitor's Enter: allowed to play
    const analyser = ctx.createAnalyser(); analyser.fftSize = 512;
    const gain = ctx.createGain(); analyser.connect(gain); gain.connect(ctx.destination); // ducked when the visitor talks
    const sources = []; const segments = new Map(); const order = [];
    let cursor = 0; let stopped = false; let serverDone = false; let started = false; let fallback = null;
    let interrupted = false; // stopped by the visitor (Esc, stop, talking over it), not played out
    let resolveDone; const finished = new Promise((r) => { resolveDone = r; });
    const levels = []; const data = new Float32Array(analyser.fftSize);
    const reduced = () => document.documentElement.classList.contains('reduced-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    let meterTimer = 0;
    const meter = () => {
      if (stopped) return;
      analyser.getFloatTimeDomainData(data);
      let sum = 0; for (const v of data) sum += v * v;
      levels.push(meterBlock(Math.sqrt(sum / data.length))); if (levels.length > 8) levels.shift();
      say(`${msg(lang, 'voiceSpeaking')}  ${reduced() ? '♪' : levels.join('')}`, 'listening');
    };
    const end = (natural = false) => {
      if (stopped) return;
      stopped = true; interrupted = !natural;
      clearInterval(meterTimer); clearTimeout(fallback);
      for (const src of sources) { try { src.stop(); } catch { /* ended */ } }
      ctx.close().catch(() => {});
      if (playing === session) { playing = null; if (m.state === 'speaking') { m.send('done'); resetStatus(); } }
      resolveDone();
    };
    const maybeEnd = () => { if (serverDone && ctx.currentTime >= cursor - 0.02) end(true); };
    const session = {
      speak: true,
      get active() { return !stopped; },
      /** The visitor cut the answer off: what the stage has not shown yet never will be (ADR 0010). */
      get interrupted() { return interrupted; },
      get audible() { return started && !stopped; },
      /** Lower the voice while the visitor may be talking over it (barge-in), or restore it. */
      duck(on) { if (!stopped) gain.gain.setTargetAtTime(on ? 0.2 : 1, ctx.currentTime, 0.04); },
      finished,
      stop: () => end(false),
      /** Characters of the answer to show now. */
      visible(length) {
        if (stopped) return length;
        if (!started && fallback === null) fallback = setTimeout(() => { if (!started) end(true); }, 6000); // no audio arrived: show the text
        return revealCount({ segments: order.map((k) => segments.get(k)), now: ctx.currentTime, length, final: false });
      },
      handle(event, d) {
        if (stopped) return;
        if (event === 'meta' && d.speech === false) {
          const l = caps.ttsLanguages[0];
          if (l) say(msg(lang, 'voiceTtsLang', { lang: msg(lang, `voiceLang_${l}`) }));
          end(true);
        } else if (event === 'say') {
          segments.set(d.seq, { start: d.start, end: d.end, t0: null, t1: null, done: false, failed: false }); order.push(d.seq);
        } else if (event === 'audio') {
          const seg = segments.get(d.seq); if (!seg || typeof d.pcm !== 'string') return;
          const bytes = Uint8Array.from(atob(d.pcm), (c) => c.charCodeAt(0));
          const pcm = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
          if (!pcm.length) return;
          const buf = ctx.createBuffer(1, pcm.length, d.rate || 24000);
          const ch = buf.getChannelData(0); for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 0x8000;
          const src = ctx.createBufferSource(); src.buffer = buf; src.connect(analyser);
          const at = Math.max(ctx.currentTime + 0.06, cursor);
          src.start(at); sources.push(src);
          src.onended = () => { sources.splice(sources.indexOf(src), 1); maybeEnd(); };
          cursor = at + buf.duration;
          if (seg.t0 == null) seg.t0 = at;
          seg.t1 = cursor;
          if (!started) {
            started = true; clearTimeout(fallback);
            if (m.state === 'generating') m.send('speak');
            channel?.postMessage('speaking');
            meterTimer = setInterval(meter, 90);
          }
        } else if (event === 'audio-end') {
          const seg = segments.get(d.seq); if (!seg) return;
          seg.done = true;
          if (d.failed) { seg.failed = true; say(msg(lang, 'voiceTtsFailed')); }
        } else if (event === 'speech-done') {
          serverDone = true;
          if (!started) end(true); else maybeEnd();
        }
      },
    };
    playing = session;
    return session;
  }

  // ----- the terminal's hooks -----
  const api = {
    get state() { return m.state; },
    loadCaps,
    /**
     * The mic button: start a conversation, or, while one runs ("■ stop"), end it, exactly like Esc:
     * microphone closed, voice silent, an answer still streaming stopped. A turn ends by itself at a
     * pause (or with Enter); the button never sends half a sentence and never reopens the microphone.
     */
    async toggle() {
      if (!m.conversing) return start();
      cancel();
      document.querySelector('.ai-stop')?.click();
      return undefined;
    },
    /** The visitor typed a line and pressed Enter: typing takes over from the conversation. */
    submitted() {
      if (m.state === 'listening' || m.state === 'speaking') cancel({ quiet: true });
    },
    /**
     * runAsk is about to send a question: a speech session when this is a spoken question and the
     * visitor wants audio (voice on, not muted, the server reads aloud), else null.
     */
    speechFor() {
      if (m.state !== 'generating' || m.muted || !caps.tts) return null;
      try { return createSpeech(); } catch { return null; }
    },
    /** runAsk finished (and its speech, if any): voice is idle again. */
    answered() {
      if (m.state === 'generating') m.send('answered');
    },
    /** Keys on the prompt while voice is busy. Returns true when handled. */
    key(e) {
      if (m.state === 'listening' && e.key === 'Enter' && (!input.value.trim() || input.classList.contains('voice-live'))) { e.preventDefault(); endTurn(); return true; }
      if (e.key === 'Escape' && m.conversing) {
        // While an answer streams, the terminal's own Esc stops it; voice ends the conversation as well.
        cancel(); return m.state !== 'generating' && !document.querySelector('.ai-stop');
      }
      return false;
    },
    /** `voice`, `voice on|off`, `mute`, `unmute`: returns the lines to print. */
    async command(action) {
      await loadCaps();
      const line = (t, c = 'meta') => [{ t, c }];
      const unavailable = m.state === 'unavailable';
      if (action === 'status') {
        const langs = (l) => (l.length ? l.join(', ') : msg(lang, 'voiceStatusOff'));
        const out = [line(msg(lang, 'voiceStatus', { on: msg(lang, enabled && !unavailable ? 'on' : 'off'), stt: langs(caps.sttLanguages), tts: caps.tts ? `${langs(caps.ttsLanguages)}${m.muted ? ` (${msg(lang, 'voiceMuted')})` : ''}` : msg(lang, 'voiceStatusOff') }), 'strong')];
        if (unavailable) out.push(line(msg(lang, hasMicApi ? 'voiceUnavailable' : 'voiceNoMic')));
        else {
          out.push(line(msg(lang, 'voiceUsage')));
          const l = recogniseLanguage(lang, caps.sttLanguages);
          if (l && l !== lang) out.push(line(msg(lang, 'voiceLangNote', { lang: msg(lang, `voiceLang_${l}`) })));
          out.push([{ t: `${msg(lang, 'voicePrivacy')} `, c: 'meta' }, { t: '→ privacy', v: 'privacy.md' }]);
        }
        return out;
      }
      if (action === 'on') {
        if (unavailable) return [line(msg(lang, hasMicApi ? 'voiceUnavailable' : 'voiceNoMic'))];
        enabled = true; render();
        if (!m.conversing) queueMicrotask(() => start());
        return [line(msg(lang, 'voiceOn'))];
      }
      if (action === 'off') { cancel({ quiet: true }); enabled = false; m.send('off'); render(); resetStatus(); return [line(msg(lang, 'voiceOff'))]; }
      if (action === 'mute' || action === 'unmute') {
        m.send(action);
        if (action === 'mute') stopAudio();
        try { localStorage.setItem(MUTE_KEY, m.muted ? '1' : '0'); } catch { /* memory only */ }
        render();
        return [line(msg(lang, action === 'mute' ? 'voiceMuted' : 'voiceUnmuted'))];
      }
      return [];
    },
    /** Navigation or a document swap: the microphone is not needed any more. */
    navigated() { if (m.state === 'listening' || m.state === 'transcribing' || m.state === 'permission') cancel({ quiet: true }); },
  };

  mic?.addEventListener('click', (e) => { e.preventDefault(); api.toggle(); });
  audioBtn?.addEventListener('click', () => { api.command(m.muted ? 'unmute' : 'mute'); });
  // Lifecycle: no recording in a hidden tab, nothing left running when the page goes; one tab speaks.
  document.addEventListener('visibilitychange', () => { if (document.hidden && m.conversing) cancel({ quiet: true }); });
  window.addEventListener('pagehide', () => { cancel({ quiet: true }); });
  channel?.addEventListener('message', (e) => { if (e.data === 'speaking') stopAudio(); });
  render();
  // Ask the server what it offers once the page is idle (one small GET), so the mic only shows when real.
  (window.requestIdleCallback ?? ((f) => setTimeout(f, 800)))(() => loadCaps());
  return api;
}
