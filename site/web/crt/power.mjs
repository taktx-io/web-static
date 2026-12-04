// Boot screen + power-on (once per session) and the virtual reboot cycle, all purely visual.
// Content is in the page from the start. The boot screen covers it for about 20 s and any key, click
// or tap skips it; the power-on never blocks anything.

import { bootScreen } from './boot.mjs';

const SESSION_KEY = 'taktx.powered';

const once = () => {
  try { if (sessionStorage.getItem(SESSION_KEY)) return false; sessionStorage.setItem(SESSION_KEY, '1'); return true; } catch { return false; }
};

/** First load of a session: boot screen, then power-on. */
export async function startUp(frame, settings) {
  if (!settings.active().persistence || !once()) { document.documentElement.classList.remove('boot'); return; }
  await bootAndSwitch(frame);
}

// The degauss "thunk" when the set comes on: a low thump with a short mains buzz. Synthesised, quiet,
// follows the sound setting (taktx.sound), silent where the browser allows no sound yet.
export function thunk() {
  try { if (localStorage.getItem('taktx.sound') === 'off') return; } catch { /* default on */ }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx || navigator.userActivation?.hasBeenActive === false) return;
  try {
    const ctx = new Ctx(); const t = ctx.currentTime + 0.02;
    const thump = ctx.createOscillator(); const tg = ctx.createGain();
    thump.frequency.setValueAtTime(90, t); thump.frequency.exponentialRampToValueAtTime(42, t + 0.25);
    tg.gain.setValueAtTime(0, t); tg.gain.linearRampToValueAtTime(0.18, t + 0.01); tg.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    thump.connect(tg); tg.connect(ctx.destination); thump.start(t); thump.stop(t + 0.32);
    const buzz = ctx.createOscillator(); const bp = ctx.createBiquadFilter(); const bg = ctx.createGain();
    buzz.type = 'sawtooth'; buzz.frequency.value = 100;
    bp.type = 'bandpass'; bp.frequency.value = 300; bp.Q.value = 2;
    bg.gain.setValueAtTime(0, t); bg.gain.linearRampToValueAtTime(0.03, t + 0.03); bg.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    buzz.connect(bp); bp.connect(bg); bg.connect(ctx.destination); buzz.start(t); buzz.stop(t + 0.6);
    setTimeout(() => ctx.close().catch(() => {}), 900);
  } catch { /* no sound: fine */ }
}

/**
 * The tube comes on (the dot is the power-off): a degauss thunk, a bright line in the middle that
 * opens up into the picture — too bright and soft at first — a brief degauss wobble, then the
 * warm-up: dim, brightening over about 4 s. Applied to the BIOS screen (`el`), on black.
 * Resolves when the picture is open, so the BIOS text can start; the warm-up goes on.
 */
export function tubeOn(el) {
  if (typeof el.animate !== 'function') return Promise.resolve();
  thunk();
  // Times as fractions of 2.4 s; each step has its own easing (an effect-wide easing would warp them).
  const open = el.animate([
    { transform: 'scale(.86, .003)', filter: 'brightness(4) blur(1px)', opacity: 0, easing: 'ease-out' },
    { transform: 'scale(1, .004)', filter: 'brightness(4) blur(1px)', opacity: 1, offset: .08, easing: 'linear' },
    { transform: 'scale(1, .005)', filter: 'brightness(3.2) blur(1px)', opacity: 1, offset: .28, easing: 'cubic-bezier(.2,.7,.3,1)' },
    { transform: 'scale(1, 1.02)', filter: 'brightness(1.6) blur(.7px)', opacity: 1, offset: .6, easing: 'ease-in-out' },
    { transform: 'scale(1, .994)', filter: 'brightness(.9) blur(.5px)', opacity: 1, offset: .76, easing: 'ease-out' },
    { transform: 'scale(1, 1)', filter: 'brightness(.55) blur(.5px)', opacity: 1 },
  ], { duration: 2400, easing: 'linear' });
  // The beam itself: a bright line with a glow while the picture is still a line, fading as it opens.
  const beam = document.createElement('div');
  beam.className = 'crt-beam'; beam.setAttribute('aria-hidden', 'true');
  document.body.append(beam);
  beam.animate([
    { opacity: 0, transform: 'scaleX(.86)' },
    { opacity: 1, transform: 'scaleX(1)', offset: .08 },
    { opacity: .95, transform: 'scaleX(1)', offset: .28 },
    { opacity: 0, transform: 'scaleX(1) scaleY(6)', offset: .45 },
    { opacity: 0 },
  ], { duration: 2400, easing: 'linear' }).finished.catch(() => {}).finally(() => beam.remove());
  open.finished.catch(() => {}).then(() => {
    el.animate([
      { transform: 'translateX(0) skewX(0)' },
      { transform: 'translateX(2px) skewX(.5deg)', offset: .25 },
      { transform: 'translateX(-1.5px) skewX(-.35deg)', offset: .5 },
      { transform: 'translateX(.8px) skewX(.15deg)', offset: .75 },
      { transform: 'translateX(0) skewX(0)' },
    ], { duration: 600, easing: 'ease-out' });
    // warm-up: the tube brightens to its normal level
    el.animate([{ filter: 'brightness(.55) blur(.5px)' }, { filter: 'brightness(1) blur(0)' }], { duration: 4000, easing: 'ease-out', fill: 'forwards' });
  });
  return new Promise((r) => setTimeout(r, 1700));
}

/**
 * From the BIOS to the system: the monitor is already on, so no power-on — a short video mode
 * switch: blank for a moment, a flicker, the picture.
 */
export function modeSwitch(frame) {
  if (typeof frame.animate !== 'function') return Promise.resolve();
  frame.classList.add('powering');
  return frame.animate([
    { opacity: 0, filter: 'brightness(1.5)' },
    { opacity: 0, filter: 'brightness(1.5)', offset: .35 },
    { opacity: 1, filter: 'brightness(1.3)', offset: .5 },
    { opacity: .78, filter: 'brightness(1.15)', offset: .62 },
    { opacity: 1, filter: 'brightness(1)' },
  ], { duration: 800, easing: 'linear' }).finished.catch(() => {}).finally(() => frame.classList.remove('powering'));
}

/** The BIOS screen on a tube that comes on, on black; then the switch to the system. */
async function bootAndSwitch(frame) {
  const black = document.createElement('div');
  black.className = 'crt-off'; black.setAttribute('aria-hidden', 'true'); black.style.opacity = '1';
  black.style.pointerEvents = 'auto'; // nothing underneath is clickable while the BIOS runs
  document.body.append(black);
  // "sound on" on the boot screen: a short black pause, then the whole boot again, with sound
  while ((await bootScreen({ powerUp: tubeOn })) === 'sound') await new Promise((r) => setTimeout(r, 600));
  black.remove();
  await modeSwitch(frame);
}

/**
 * Reboot: the picture collapses to a horizontal line, the line shrinks to a dot that glows and fades,
 * a short black screen, the boot screen, then power-on. `reset` runs while the screen is black.
 */
export async function reboot(frame, settings, reset) {
  if (!settings.active().persistence || typeof frame.animate !== 'function') {
    // Effects off or reduced motion: still visibly a restart, without motion — a black screen with
    // one line for a moment, the session reset underneath.
    const off = document.createElement('div'); off.className = 'crt-off crt-still'; off.setAttribute('aria-hidden', 'true');
    off.textContent = document.documentElement.lang === 'nl' ? 'Herstarten…' : 'Restarting…';
    off.style.opacity = '1';
    document.body.append(off);
    await reset();
    await new Promise((r) => setTimeout(r, 650));
    off.remove();
    return;
  }
  const off = document.createElement('div'); off.className = 'crt-off'; off.setAttribute('aria-hidden', 'true');
  const dot = document.createElement('div'); dot.className = 'crt-dot'; dot.setAttribute('aria-hidden', 'true');
  const beam = document.createElement('div'); beam.className = 'crt-beam'; beam.setAttribute('aria-hidden', 'true');
  document.body.append(off, dot, beam);
  // 1. the picture collapses vertically, brightening, into a line (0.7 s)
  await frame.animate([
    { transform: 'scale(1, 1)', filter: 'brightness(1)', easing: 'cubic-bezier(.45,0,.8,.4)' },
    { transform: 'scale(1, .18)', filter: 'brightness(1.7)', offset: .7, easing: 'cubic-bezier(.3,0,.6,1)' },
    { transform: 'scale(1, .004)', filter: 'brightness(3)' },
  ], { duration: 700, fill: 'forwards' }).finished;
  // 2. the line: a bright beam where the picture was (the page around it is already dark)
  frame.style.visibility = 'hidden';
  off.style.opacity = '1';
  await beam.animate([{ opacity: 1, transform: 'scaleX(1)' }, { opacity: 1, transform: 'scaleX(1)' }], { duration: 260, fill: 'forwards' }).finished;
  // 3. the line shrinks to the dot (0.45 s), 4. the dot glows and fades (1.2 s)
  const shrink = beam.animate([
    { transform: 'scaleX(1)', opacity: 1 },
    { transform: 'scaleX(.004)', opacity: .9 },
  ], { duration: 450, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
  dot.animate([{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: 1, offset: .4 }, { opacity: 0 }], { duration: 1600, fill: 'forwards' });
  await shrink.finished;
  beam.remove();
  await new Promise((r) => setTimeout(r, 1200));
  // 4. black, reset the session underneath
  await reset();
  await new Promise((r) => setTimeout(r, 120));
  frame.getAnimations().forEach((a) => a.cancel());
  frame.style.visibility = '';
  off.remove(); dot.remove();
  // 5. the boot screen, then power-on
  await bootAndSwitch(frame);
}

/**
 * `degauss`: the button on an old monitor. A thunk, the picture shudders and settles, and a ring of
 * distortion sweeps out and fades. Without motion (effects off, reduced motion) only the sound.
 */
export function degauss(frame, settings) {
  thunk();
  if (!settings.active().persistence || typeof frame.animate !== 'function') return Promise.resolve();
  const ring = document.createElement('div'); ring.className = 'crt-degauss'; ring.setAttribute('aria-hidden', 'true');
  document.body.append(ring);
  ring.animate([
    { transform: 'scale(.2)', opacity: .9 },
    { transform: 'scale(1.6)', opacity: .5, offset: .5 },
    { transform: 'scale(2.6)', opacity: 0 },
  ], { duration: 1300, easing: 'ease-out' }).finished.catch(() => {}).finally(() => ring.remove());
  return frame.animate([
    { transform: 'none', filter: 'brightness(1)' },
    { transform: 'translate(3px, -1px) skewX(1.2deg) scale(1.006)', filter: 'brightness(1.35) contrast(1.1)', offset: .08 },
    { transform: 'translate(-3px, 1px) skewX(-1deg) scale(.996)', filter: 'brightness(.85)', offset: .2 },
    { transform: 'translate(2px, 0) skewX(.6deg) scale(1.003)', filter: 'brightness(1.15)', offset: .34 },
    { transform: 'translate(-1.5px, 0) skewX(-.4deg)', filter: 'brightness(.95)', offset: .5 },
    { transform: 'translate(.8px, 0) skewX(.2deg)', filter: 'brightness(1.05)', offset: .68 },
    { transform: 'translate(-.3px, 0) skewX(-.08deg)', offset: .84 },
    { transform: 'none', filter: 'brightness(1)' },
  ], { duration: 1400, easing: 'linear' }).finished.catch(() => {});
}

// A dull thud: a hand on the side of the cabinet. Lower and shorter than the degauss thunk, with a
// little rattle of the casing. Synthesised, follows the sound setting.
function thud() {
  try { if (localStorage.getItem('taktx.sound') === 'off') return; } catch { /* default on */ }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx || navigator.userActivation?.hasBeenActive === false) return;
  try {
    const ctx = new Ctx(); const t = ctx.currentTime + 0.01;
    const body = ctx.createOscillator(); const bg = ctx.createGain();
    body.frequency.setValueAtTime(70, t); body.frequency.exponentialRampToValueAtTime(34, t + 0.18);
    bg.gain.setValueAtTime(0, t); bg.gain.linearRampToValueAtTime(0.3, t + 0.005); bg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    body.connect(bg); bg.connect(ctx.destination); body.start(t); body.stop(t + 0.25);
    const len = Math.floor(ctx.sampleRate * 0.12); const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    const noise = ctx.createBufferSource(); noise.buffer = buf;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const ng = ctx.createGain(); ng.gain.value = 0.22;
    noise.connect(lp); lp.connect(ng); ng.connect(ctx.destination); noise.start(t);
    setTimeout(() => ctx.close().catch(() => {}), 600);
  } catch { /* no sound: fine */ }
}

function overlay(cls) {
  const el = document.createElement('div'); el.className = cls; el.setAttribute('aria-hidden', 'true');
  document.body.append(el);
  return el;
}

// The picture jumps sideways and wobbles back, with a flicker and a few sync lines rolling through.
function jolt(frame) {
  const lines = overlay('crt-sync');
  lines.animate([{ opacity: 0, backgroundPositionY: '0px' }, { opacity: .7, offset: .15 }, { opacity: 0, backgroundPositionY: '-180px' }],
    { duration: 420, easing: 'linear' }).finished.catch(() => {}).finally(() => lines.remove());
  return frame.animate([
    { transform: 'none', filter: 'brightness(1)' },
    { transform: 'translate(-9px, 2px) rotate(-.25deg)', filter: 'brightness(1.4)', offset: .06 },
    { transform: 'translate(7px, -1px) rotate(.15deg)', filter: 'brightness(.7)', offset: .18 },
    { transform: 'translate(-4px, 1px)', filter: 'brightness(1.2)', offset: .32 },
    { transform: 'translate(2.5px, 0)', filter: 'brightness(.92)', offset: .48 },
    { transform: 'translate(-1px, 0)', offset: .66 },
    { transform: 'none', filter: 'brightness(1)' },
  ], { duration: 650, easing: 'linear' }).finished.catch(() => {});
}

// Vertical hold lost: the picture jumps up and down and a black blanking bar rolls through, until
// it locks again by itself after about two seconds, or at the next bang.
function roll(frame) {
  const bar = overlay('crt-vroll');
  const barAnim = bar.animate([{ transform: 'translateY(-20vh)' }, { transform: 'translateY(110vh)' }],
    { duration: 420, iterations: 5, easing: 'linear' });
  const pic = frame.animate([
    { transform: 'translateY(0)' }, { transform: 'translateY(-7%)', offset: .25 }, { transform: 'translateY(4%)', offset: .5 },
    { transform: 'translateY(-5%)', offset: .75 }, { transform: 'translateY(0)' },
  ], { duration: 420, iterations: 5, easing: 'linear' });
  const stop = () => { barAnim.cancel(); pic.cancel(); bar.remove(); };
  pic.finished.then(() => { stop(); if (rolling?.pic === pic) { rolling = null; jolt(frame); } }, () => {});
  return { pic, stop };
}

let rolling = null;
let bangs = [];
/**
 * `bang` (and a triple click on the bezel, or a shake): a hand on the side of the set. A thud, a
 * jolt, and now and then (1 in 5) the picture loses vertical hold until it locks again or the next
 * bang fixes it. Four bangs within a few seconds get a hint. Returns what happened — 'hit', 'roll',
 * 'fixed' or 'many' — for the terminal's message. Without motion only the sound, and never a roll.
 */
export function bang(frame, settings, random = Math.random) {
  thud();
  const now = performance.now();
  bangs = bangs.filter((t) => now - t < 6000); bangs.push(now);
  const motion = settings.active().persistence && typeof frame.animate === 'function';
  if (rolling) { rolling.stop(); rolling = null; if (motion) jolt(frame); return 'fixed'; }
  if (bangs.length >= 4) { if (motion) jolt(frame); return 'many'; }
  if (motion && random() < 0.2) { rolling = roll(frame); return 'roll'; }
  if (motion) jolt(frame);
  return 'hit';
}
