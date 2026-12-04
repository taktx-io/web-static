// Sound effects for the games, synthesised with the Web Audio API: no audio files, nothing fetched.
// The AudioContext is created on the player's first key press or tap (browsers allow sound only after
// a user gesture). Quiet by design; M or the ♪ button switches sound off, kept in this browser.

const KEY = 'taktx.sound';
const readOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };

export function createSfx() {
  let ac = null; let master = null; let noise = null;
  let on = readOn();
  let thrust = null; // { src, gain }
  let hum = null;    // a continuous tone (the mainframe)

  function ensure() {
    if (ac || !on) return !!ac;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ac = new AC();
    master = ac.createGain(); master.gain.value = 0.16; master.connect(ac.destination);
    const len = ac.sampleRate; noise = ac.createBuffer(1, len, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  const now = () => ac.currentTime;

  /** A tone with a pitch slide and a fast decay. */
  function tone({ type = 'square', from = 440, to = from, dur = 0.12, vol = 0.5, delay = 0 }) {
    if (!on || !ensure()) return;
    const t = now() + delay;
    const o = ac.createOscillator(); const g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  /** A burst of filtered noise: explosions and crashes. */
  function burst({ dur = 0.35, vol = 0.8, freq = 1200, to = 200 }) {
    if (!on || !ensure()) return;
    const t = now();
    const src = ac.createBufferSource(); src.buffer = noise;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(master); src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }

  return {
    /** Call on the first user gesture so later sounds may play. */
    unlock() { if (on && ensure() && ac.state === 'suspended') ac.resume(); },
    get on() { return on; },
    toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* fine */ }
      if (!on) { this.thrust(false); this.hum(false); } else this.unlock();
      return on;
    },
    fire: () => tone({ from: 880, to: 220, dur: 0.09, vol: 0.35 }),
    blip: () => tone({ from: 660, dur: 0.05, vol: 0.25 }),
    explode: (size = 1) => burst({ dur: 0.18 + size * 0.25, vol: 0.5 + size * 0.3, freq: 1800 / size, to: 120 }),
    hit: () => tone({ type: 'sawtooth', from: 220, to: 110, dur: 0.08, vol: 0.4 }),
    death: () => { burst({ dur: 0.9, vol: 1, freq: 900, to: 60 }); tone({ type: 'sawtooth', from: 330, to: 40, dur: 0.8, vol: 0.4 }); },
    warp: () => tone({ type: 'sine', from: 200, to: 1600, dur: 0.25, vol: 0.4 }),
    fail: () => { tone({ type: 'square', from: 300, dur: 0.12, vol: 0.4 }); tone({ type: 'square', from: 200, dur: 0.2, vol: 0.4, delay: 0.14 }); },
    extra: () => [523, 659, 784, 1047].forEach((f, i) => tone({ from: f, dur: 0.12, vol: 0.3, delay: i * 0.08 })),
    success: () => [392, 523, 659, 784].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.18, vol: 0.45, delay: i * 0.1 })),
    alarm: () => tone({ type: 'square', from: 990, dur: 0.07, vol: 0.2 }),
    /** Continuous engine noise while thrusting. */
    thrust(active) {
      if (active && on && ensure() && !thrust) {
        const src = ac.createBufferSource(); src.buffer = noise; src.loop = true;
        const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
        const g = ac.createGain(); g.gain.setValueAtTime(0.001, now()); g.gain.exponentialRampToValueAtTime(0.35, now() + 0.05);
        src.connect(f).connect(g).connect(master); src.start();
        thrust = { src, g };
      } else if (!active && thrust) {
        const { src, g } = thrust; thrust = null;
        g.gain.setTargetAtTime(0.0001, now(), 0.03); src.stop(now() + 0.15);
      }
    },
    /** A low warbling hum while something big is on screen (the legacy mainframe). */
    hum(active) {
      if (active && on && ensure() && !hum) {
        const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = 110;
        const lfo = ac.createOscillator(); lfo.frequency.value = 6; const depth = ac.createGain(); depth.gain.value = 25;
        lfo.connect(depth).connect(o.frequency);
        const g = ac.createGain(); g.gain.value = 0.06;
        o.connect(g).connect(master); o.start(); lfo.start();
        hum = { o, lfo, g };
      } else if (!active && hum) {
        const { o, lfo, g } = hum; hum = null;
        g.gain.setTargetAtTime(0.0001, now(), 0.05); o.stop(now() + 0.3); lfo.stop(now() + 0.3);
      }
    },
    close() { this.thrust(false); this.hum(false); if (ac) ac.close().catch(() => {}); ac = null; },
  };
}
