// BIOS-style boot screen and a DOS-style start (about 17 s, part of the experience): shown before the power-on on the first visit of a session and
// on `reboot`. Purely visual and skippable: any key, click or tap ends it at once. Without JavaScript,
// with reduced motion or with the effects off it never runs (the page is in the DOM underneath all
// along, and the overlay is aria-hidden). The text is a pastiche: no real BIOS vendor is imitated.

const HINT = {
  nl: 'Druk op een toets om over te slaan',
  en: 'Press any key to skip',
};
// The browser keeps a page silent until the visitor has clicked or typed, so a first visit boots
// without sound. A small button offers it: one click is permission enough, and the machine boots
// again from the start, now with its beep, fan and disk.
const SOUND = { nl: 'geluid aan', en: 'sound on' };
const SOUND_TITLE = { nl: 'Opnieuw opstarten met geluid', en: 'Boot again with sound' };
const silent = () => {
  try { if (localStorage.getItem('taktx.sound') === 'off') return true; } catch { /* default on */ }
  return navigator.userActivation?.hasBeenActive === false;
};

const sleep = (ms, signal) => new Promise((resolve) => {
  if (signal.aborted) return resolve();
  const t = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

// dotted lines as in a BIOS, shorter on a narrow (phone) screen so they do not wrap
const dots = (label, value, width = innerWidth < 560 ? 18 : 34) => `${label} ${'.'.repeat(Math.max(2, width - label.length))} ${value}`;

/**
 * What the browser tells about this machine, without asking anything: processor cores, memory
 * (Chrome/Edge only, rounded and capped at 8 GB by the browser), screen, pointer, language, whether
 * a microphone exists (no permission asked, no name), and whether this site offers voice. Shown on
 * the screen only; nothing is sent anywhere. Missing facts get a period-correct fallback.
 */
async function machine() {
  const f = {
    cores: navigator.hardwareConcurrency || null,
    memGB: navigator.deviceMemory || null,
    screen: `${Math.round(screen.width * devicePixelRatio)}x${Math.round(screen.height * devicePixelRatio)}`,
    touch: matchMedia('(pointer: coarse)').matches,
    lang: navigator.language || 'en',
    mic: null, voice: null,
  };
  const within = (promise, ms) => Promise.race([promise, new Promise((r) => setTimeout(() => r(null), ms))]);
  try {
    const devices = await within(navigator.mediaDevices?.enumerateDevices?.() ?? Promise.resolve(null), 800);
    if (devices) f.mic = devices.some((d) => d.kind === 'audioinput');
  } catch { /* unknown */ }
  try {
    let caps = null;
    try { caps = JSON.parse(sessionStorage.getItem('taktx.voice.caps'))?.caps ?? null; } catch { /* none */ }
    caps ??= await within(fetch('/api/assistant/voice', { headers: { accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)).catch(() => null), 1200);
    f.voice = caps?.stt ? caps : null;
  } catch { /* no voice */ }
  return f;
}

/** The screen, as steps: [delay before, text], a memory count, or a sound. */
function script(f) {
  const memMB = f.memGB ? f.memGB * 1024 : null;
  const langs = (f.voice?.sttLanguages ?? []).join(', ');
  return [
    ['spin', 16],
    [600, 'TaktX Phosphor BIOS v1.0'],
    [220, 'Read-only workstation, 80x25 text, P1 green phosphor'],
    [500, ''],
    [300, dots('Processor', f.cores ? `${f.cores} cores` : '1 core, 4.77 MHz')],
    [200, ''],
    ['memory', memMB],
    ['beep'],
    [450, ''],
    [380, dots('Keyboard', `OK, ${f.lang}`)],
    [380, dots('Pointing device', f.touch ? 'OK, touch' : 'OK, mouse')],
    ['rattle', 0.6],
    [520, dots('Fixed disk 0', 'site content, read-only')],
    [380, dots('Fixed disk 1', 'none')],
    [380, dots('Display adapter', `phosphor mono, ${f.screen}`)],
    [380, dots('Audio', 'speaker OK')],
    [380, dots('Microphone', f.mic === null ? 'unknown' : f.mic ? 'found' : 'none')],
    [650, ''],
    [450, 'Booting from fixed disk 0 ...'],
    ['rattle', 1.6],
    [1900, ''],
    // the operating system starts: a DOS-style homage in TaktX's own words
    [300, 'Starting TaktX-DOS ...'],
    [900, ''],
    ['rattle', 0.5],
    [700, `HIMEM.SYS: extended memory manager loaded, ${memMB ? `${(memMB - 1).toLocaleString('en')}M` : '15360K'} available`],
    ['rattle', 0.4],
    [800, 'PHOSPHOR.SYS: display driver loaded, 80x25 text, P1 green'],
    ['rattle', 0.3],
    [700, 'MOUSE.COM: pointing device driver installed'],
    ...(f.voice ? [['rattle', 0.3], [800, `VOICE.SYS: speech driver loaded (${langs}): click mic or type voice on`]] : []),
    [900, ''],
    [500, 'C:\\> CD \\TAKTX'],
    [800, 'C:\\TAKTX> TAKTX.EXE'],
    ['rattle', 0.9],
    [1800, null], // the last line stays with the cursor for a moment, like a program being loaded
  ];
}

// Boot sounds, synthesised with Web Audio (no audio files), quiet, original: the POST beep after the
// memory test, the hard disk spinning up when it is detected, and seek clicks while booting from it.
// They follow the sound setting of the games (taktx.sound), stop when the boot screen is skipped, and
// stay silent where the browser does not allow sound yet (a first visit before any click or key).
function bootSound(signal) {
  try { if (localStorage.getItem('taktx.sound') === 'off') return null; } catch { /* default on */ }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx || navigator.userActivation?.hasBeenActive === false) return null;
  let ctx;
  try { ctx = new Ctx(); } catch { return null; }
  const out = ctx.createGain(); out.gain.value = 1; out.connect(ctx.destination);
  // When the real screen shows (or the boot is skipped) the machine does not go silent at once: the
  // fan and the disk fade out over a few seconds, the whine sinking a little as they go.
  let stopped = false; const running = [];
  const stop = (fade = 1.4) => {
    if (stopped) return; stopped = true;
    const now = ctx.currentTime;
    out.gain.cancelScheduledValues(now); out.gain.setValueAtTime(out.gain.value, now); out.gain.setTargetAtTime(0, now, fade);
    for (const f of running) { f.cancelScheduledValues(now); f.setValueAtTime(f.value, now); f.exponentialRampToValueAtTime(Math.max(1, f.value * 0.6), now + fade * 4); }
    setTimeout(() => ctx.close().catch(() => {}), fade * 5000 + 200);
  };
  signal.addEventListener('abort', () => stop(0.5), { once: true });
  // white noise, reused for the clicks
  const noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
  const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const click = (t, level = 1) => {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200 + Math.random() * 1800; bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09 * level, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.018 + Math.random() * 0.01);
    src.connect(bp); bp.connect(g); g.connect(out); src.start(t); src.stop(t + 0.05);
    // the head's thump: a short low tick under the click
    const o = ctx.createOscillator(); const og = ctx.createGain(); o.frequency.value = 140 + Math.random() * 60;
    og.gain.setValueAtTime(0.03 * level, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.03);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.035);
  };
  return {
    beep() {
      const t = ctx.currentTime + 0.02;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'square'; osc.frequency.value = 880;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.005);
      g.gain.setValueAtTime(0.05, t + 0.17); g.gain.linearRampToValueAtTime(0, t + 0.19);
      osc.connect(g); g.connect(out); osc.start(t); osc.stop(t + 0.2);
    },
    /**
     * The machine running: the power supply's fan (filtered noise, a steady whoosh) from the start,
     * and the hard disk spinning up — a low motor note and a faint whine rising over a few seconds —
     * then holding steady until the boot is over (`done` fades it all out).
     */
    spin() {
      const t = ctx.currentTime + 0.02;
      const len = ctx.sampleRate * 2; const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
      let b = 0; for (let i = 0; i < len; i++) { b = 0.985 * b + 0.015 * (Math.random() * 2 - 1); d[i] = b * 6; } // brown-ish noise
      const fan = ctx.createBufferSource(); fan.buffer = buf; fan.loop = true;
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 480;
      const fb = ctx.createBiquadFilter(); fb.type = 'peaking'; fb.frequency.value = 180; fb.gain.value = 6; fb.Q.value = 1.5; // fan blade rumble
      const fg = ctx.createGain(); fg.gain.setValueAtTime(0, t); fg.gain.linearRampToValueAtTime(0.016, t + 0.8);
      fan.connect(fl); fl.connect(fb); fb.connect(fg); fg.connect(out); fan.start(t);
      // disk motor: 3600 rpm → a 60 Hz note with harmonics, softened
      const motor = ctx.createOscillator(); motor.type = 'triangle';
      motor.frequency.setValueAtTime(8, t + 0.6); motor.frequency.exponentialRampToValueAtTime(60, t + 4.5);
      const ml = ctx.createBiquadFilter(); ml.type = 'lowpass'; ml.frequency.value = 300;
      const mg = ctx.createGain(); mg.gain.setValueAtTime(0, t + 0.6); mg.gain.linearRampToValueAtTime(0.03, t + 3); mg.gain.linearRampToValueAtTime(0.018, t + 6);
      motor.connect(ml); ml.connect(mg); mg.connect(out); motor.start(t + 0.6);
      // the whine of the platters and bearings, rising with the motor
      const whine = ctx.createOscillator(); whine.type = 'sine';
      whine.frequency.setValueAtTime(120, t + 0.6); whine.frequency.exponentialRampToValueAtTime(1440, t + 4.5);
      const wg = ctx.createGain(); wg.gain.setValueAtTime(0, t + 0.6); wg.gain.linearRampToValueAtTime(0.006, t + 3.5); wg.gain.linearRampToValueAtTime(0.0035, t + 6);
      whine.connect(wg); wg.connect(out); whine.start(t + 0.6);
      running.push(motor.frequency, whine.frequency, fl.frequency);
    },
    /** Seek clicks at irregular intervals for `seconds`: the rattle of a disk being read. */
    rattle(seconds) {
      let t = ctx.currentTime + 0.03; const end = t + seconds;
      while (t < end) {
        const burst = Math.random() < 0.3;
        click(t, burst ? 1 : 0.6 + Math.random() * 0.4);
        t += burst ? 0.018 + Math.random() * 0.02 : 0.04 + Math.random() * 0.11;
      }
    },
    done() { if (!signal.aborted) stop(1.4); },
  };
}

/** Runs the boot screen. Resolves when it has finished or was skipped: 'sound' when the visitor asked
 * for sound and it should boot again, otherwise undefined. */
export function bootScreen({ lang = document.documentElement.lang, powerUp = null } = {}) {
  const el = document.createElement('div');
  el.className = 'crt-boot';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<pre class="boot-text"></pre><p class="boot-hint"><span></span></p>`;
  el.querySelector('.boot-hint span').textContent = HINT[lang] ?? HINT.en;
  let withSound = false;
  if (silent()) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'boot-sound'; btn.tabIndex = -1;
    btn.textContent = `[ ${SOUND[lang] ?? SOUND.en} ]`; btn.title = SOUND_TITLE[lang] ?? SOUND_TITLE.en;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      try { localStorage.removeItem('taktx.sound'); } catch { /* default on */ }
      withSound = true; ctl.abort();
    });
    el.querySelector('.boot-hint').append(btn);
  }
  const pre = el.querySelector('.boot-text');
  document.body.append(el);
  document.documentElement.classList.remove('boot');

  const ctl = new AbortController();
  const skip = (e) => {
    if (e.type === 'pointerdown' && e.target instanceof Element && e.target.closest('.boot-sound')) return; // its click restarts
    e.preventDefault(); e.stopPropagation(); ctl.abort();
  };
  window.addEventListener('keydown', skip, { capture: true });
  // a click or tap anywhere skips it too (while the tube opens, the screen is only a line)
  window.addEventListener('pointerdown', skip, { capture: true });

  const lines = [];
  const show = (current = '') => {
    pre.textContent = [...lines, current].join('\n');
    const cursor = document.createElement('span');
    cursor.className = 'boot-cursor';
    pre.append(cursor);
    pre.scrollTop = pre.scrollHeight; // a full screen scrolls up, like a real terminal
  };

  const sound = bootSound(ctl.signal);
  const factsP = machine(); // gathered while the tube opens
  const run = async () => {
    show();
    // the monitor comes on first; the BIOS text starts once the picture has opened
    if (powerUp) await Promise.race([powerUp(el), new Promise((r) => ctl.signal.addEventListener('abort', r, { once: true }))]);
    const facts = await factsP;
    for (const step of script(facts)) {
      if (ctl.signal.aborted) return;
      if (step[0] === 'beep') { sound?.beep(); continue; }
      if (step[0] === 'spin') { sound?.spin(step[1]); continue; }
      if (step[0] === 'rattle') { sound?.rattle(step[1]); continue; }
      if (step[0] === 'memory') {
        // in megabytes when the browser reports memory (counted to gigabytes), else the classic 640K
        const [total, unit, stepSize] = step[1] ? [step[1], 'M', Math.max(32, Math.round(step[1] / 36))] : [640, 'K', 32];
        const fmt = (k) => `${String(k).padStart(5, '0')}${unit}`;
        for (let k = 0; k <= total && !ctl.signal.aborted; k += stepSize) {
          show(`Memory test: ${fmt(k)}`);
          await sleep(70, ctl.signal);
        }
        lines.push(`Memory test: ${fmt(total)} OK${unit === 'M' ? ` (${total / 1024} GB)` : ''}`);
        show();
        continue;
      }
      await sleep(step[0], ctl.signal);
      if (step[1] !== null) { lines.push(step[1]); show(); }
    }
  };

  return run().finally(() => {
    sound?.done();
    window.removeEventListener('keydown', skip, { capture: true });
    window.removeEventListener('pointerdown', skip, { capture: true });
    el.remove();
  }).then(() => (withSound ? 'sound' : undefined));
}
