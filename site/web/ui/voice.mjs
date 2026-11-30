// Voice in the browser (follow-up brief §5): push-to-talk into the same prompt, spoken answers on
// request. Everything goes through one state machine (voice-core.mjs). The microphone is only
// asked for after the visitor clicks mic or types `voice on`; the transcript lands at the prompt for
// correction and is sent only on Enter, as a question (`ask …`), never as a hidden command.
// Audio goes to this site's own endpoint (/api/assistant/voice/), never to a third party from the
// browser; no keys or service addresses are in this bundle.

import { createVoiceMachine, toPcm16, recogniseLanguage } from './voice-core.mjs';
import { msg } from '../engine/messages.mjs';

const ENDPOINT = '/api/assistant/voice';
const MUTE_KEY = 'taktx.voice.muted';
const CAPS_KEY = 'taktx.voice.caps';

export function createVoice({ lang, input, say, resetStatus, onChange = () => {} }) {
  const mic = document.querySelector('.mic');
  const audioBtn = document.querySelector('.voice-audio');
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* default */ }
  const m = createVoiceMachine({ available: false, muted });
  let caps = { stt: false, tts: false, sttLanguages: [], ttsLanguages: [], maxSeconds: 20 };
  let capsReady = null;
  let rec = null;        // { stream, ctx, proc, chunks, timer, started }
  let upload = null;     // AbortController for the transcription request
  let playing = null;    // { ctx, source, ctl }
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
  function render() {
    const s = m.state;
    if (mic) {
      mic.hidden = s === 'unavailable';
      const busy = s === 'listening' || s === 'speaking';
      mic.textContent = s === 'listening' || s === 'speaking' ? '■ stop' : s === 'transcribing' || s === 'permission' ? '…' : 'mic';
      mic.setAttribute('aria-pressed', String(busy));
      mic.classList.toggle('on', busy);
      mic.setAttribute('aria-label', busy ? mic.dataset.stop : mic.dataset.label);
      mic.title = mic.getAttribute('aria-label');
    }
    if (audioBtn) {
      audioBtn.hidden = !(enabled && caps.tts);
      audioBtn.setAttribute('aria-pressed', String(!m.muted));
      audioBtn.textContent = m.muted ? audioBtn.dataset.off : audioBtn.dataset.on;
    }
    document.documentElement.classList.toggle('voice-listening', s === 'listening');
    onChange(s);
  }
  m.on(render);

  // ----- recording -----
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
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = [];
    proc.onaudioprocess = (e) => { if (m.state === 'listening') chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
    src.connect(proc); proc.connect(ctx.destination); // silent output; needed for processing to run
    const started = Date.now();
    const tick = () => {
      const secs = Math.floor((Date.now() - started) / 1000);
      if (secs >= caps.maxSeconds) { stop(); return; }
      say(msg(lang, 'voiceListening', { s: secs }), 'listening');
    };
    rec = { stream, ctx, proc, src, chunks, timer: setInterval(tick, 250) };
    m.send('granted');
    tick();
    input.focus({ preventScroll: true });
    return true;
  }

  function release() {
    if (!rec) return null;
    const r = rec; rec = null;
    clearInterval(r.timer);
    try { r.proc.disconnect(); r.src.disconnect(); } catch { /* fine */ }
    r.stream.getTracks().forEach((t) => t.stop());
    const rate = r.ctx.sampleRate;
    r.ctx.close().catch(() => {});
    return { chunks: r.chunks, rate };
  }

  async function stop() {
    if (m.state !== 'listening') return;
    const r = release();
    m.send('stop');
    say(msg(lang, 'voiceTranscribing'));
    const pcm = toPcm16(r.chunks, r.rate);
    if (pcm.length < 16000 * 0.3) { m.send('nothing'); say(msg(lang, 'voiceNothing')); return; }
    upload = new AbortController();
    const language = recogniseLanguage(lang, caps.sttLanguages);
    try {
      const res = await fetch(`${ENDPOINT}/transcribe?lang=${encodeURIComponent(language)}`, {
        method: 'POST', signal: upload.signal, headers: { 'content-type': 'application/octet-stream' }, body: pcm.buffer,
      });
      const body = await res.json().catch(() => ({}));
      if (m.state !== 'transcribing') return;
      if (!res.ok) { m.send('fail'); say(msg(lang, res.status === 429 || body.code === 'busy' ? 'voiceBusy' : 'voiceFailed'), 'error'); if (res.status === 503 && body.code === 'unavailable') m.send('caps-off'); return; }
      const text = String(body.text ?? '').trim();
      if (!text) { m.send('nothing'); say(msg(lang, 'voiceNothing')); return; }
      m.send('heard');
      input.value = `ask ${text}`;
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
      input.dispatchEvent(new Event('caretmove'));
      say(msg(lang, 'voiceReview'));
    } catch (e) {
      if (e?.name !== 'AbortError' && m.state === 'transcribing') { m.send('fail'); say(msg(lang, 'voiceFailed'), 'error'); }
    } finally { upload = null; }
  }

  function cancel({ quiet = false } = {}) {
    const was = m.state;
    release();
    upload?.abort(); upload = null;
    stopAudio();
    if (m.send('cancel') && !quiet && (was === 'listening' || was === 'permission' || was === 'transcribing')) say(msg(lang, 'voiceCancelled'));
  }

  // ----- reading aloud -----
  function stopAudio() {
    if (!playing) return;
    const p = playing; playing = null;
    p.ctl.abort();
    try { p.source?.stop(); } catch { /* not started */ }
    p.ctx?.close().catch(() => {});
    if (m.state === 'speaking') { m.send('done'); resetStatus(); }
  }

  async function speakAnswer({ question, answer, sig, lang: answerLang }) {
    const ctl = new AbortController();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx(); // created right after the visitor's Enter: allowed to play
    playing = { ctx, ctl, source: null };
    m.send('speak');
    channel?.postMessage('speaking');
    say(msg(lang, 'voiceSpeaking'));
    try {
      const res = await fetch(`${ENDPOINT}/speak`, {
        method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, answer, sig, lang: answerLang }),
      });
      if (!res.ok) throw new Error('tts');
      const buf = await ctx.decodeAudioData(await res.arrayBuffer());
      if (playing?.ctl !== ctl) return;
      const source = ctx.createBufferSource();
      source.buffer = buf; source.connect(ctx.destination);
      playing.source = source;
      source.onended = () => { if (playing?.ctl === ctl) stopAudio(); };
      source.start();
    } catch (e) {
      if (playing?.ctl === ctl) { stopAudio(); if (e?.name !== 'AbortError') say(msg(lang, 'voiceTtsFailed')); }
    }
  }

  // ----- the terminal's hooks -----
  const api = {
    get state() { return m.state; },
    loadCaps,
    async toggle() {
      const s = m.state;
      if (s === 'listening') return stop();
      if (s === 'speaking') return stopAudio();
      if (s === 'permission' || s === 'transcribing') return cancel();
      return start();
    },
    /** The visitor pressed Enter on the prompt. */
    submitted(value) {
      if (m.state === 'speaking') stopAudio();
      if (m.state === 'review') { if (/\S/.test(value)) m.send('submit'); else m.send('cancel'); }
    },
    /** runAsk finished: read the answer aloud if this was a spoken question and the visitor wants audio. */
    answered(result) {
      if (m.state !== 'generating') return;
      if (!result?.answer || !result.sig || m.muted || !caps.tts) { m.send('answered'); return; }
      if (!caps.ttsLanguages.includes(result.lang)) {
        m.send('answered');
        const l = caps.ttsLanguages[0];
        if (l) say(msg(lang, 'voiceTtsLang', { lang: msg(lang, `voiceLang_${l}`) }));
        return;
      }
      speakAnswer(result);
    },
    /** Keys on the prompt while voice is busy. Returns true when handled. */
    key(e) {
      if (m.state === 'listening' && e.key === 'Enter') { e.preventDefault(); stop(); return true; }
      if (e.key === 'Escape' && (m.capturing || m.state === 'speaking')) { e.preventDefault(); cancel(); return true; }
      if (e.key === 'Escape' && m.state === 'review') { m.send('cancel'); return false; } // the terminal clears the prompt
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
        queueMicrotask(() => start());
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
    navigated() { if (m.capturing) cancel({ quiet: true }); },
  };

  mic?.addEventListener('click', (e) => { e.preventDefault(); api.toggle(); });
  audioBtn?.addEventListener('click', () => { api.command(m.muted ? 'unmute' : 'mute'); });
  // Lifecycle: no recording in a hidden tab, nothing left running when the page goes; one tab speaks.
  document.addEventListener('visibilitychange', () => { if (document.hidden && m.capturing) cancel({ quiet: true }); });
  window.addEventListener('pagehide', () => { cancel({ quiet: true }); });
  channel?.addEventListener('message', (e) => { if (e.data === 'speaking') stopAudio(); });
  render();
  // Ask the server what it offers once the page is idle (one small GET), so the mic only shows when real.
  (window.requestIdleCallback ?? ((f) => setTimeout(f, 800)))(() => loadCaps());
  return api;
}
