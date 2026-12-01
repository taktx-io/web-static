// Boot screen + power-on (once per session) and the virtual reboot cycle, all purely visual.
// Content is in the page from the start. The boot screen covers it for about 4 s and any key, click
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
function thunk() {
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
 * warm-up: dim, brightening over about 1.5 s. Applied to the BIOS screen (`el`), on black.
 * Resolves when the picture is open, so the BIOS text can start; the warm-up goes on.
 */
export function tubeOn(el) {
  if (typeof el.animate !== 'function') return Promise.resolve();
  thunk();
  // Times as fractions of 1.1 s; each step has its own easing (an effect-wide easing would warp them).
  const open = el.animate([
    { transform: 'scale(.86, .003)', filter: 'brightness(4) blur(1px)', opacity: 0, easing: 'ease-out' },
    { transform: 'scale(1, .004)', filter: 'brightness(4) blur(1px)', opacity: 1, offset: .08, easing: 'linear' },
    { transform: 'scale(1, .005)', filter: 'brightness(3.2) blur(1px)', opacity: 1, offset: .28, easing: 'cubic-bezier(.2,.7,.3,1)' },
    { transform: 'scale(1, 1.02)', filter: 'brightness(1.6) blur(.7px)', opacity: 1, offset: .6, easing: 'ease-in-out' },
    { transform: 'scale(1, .994)', filter: 'brightness(.9) blur(.5px)', opacity: 1, offset: .76, easing: 'ease-out' },
    { transform: 'scale(1, 1)', filter: 'brightness(.55) blur(.5px)', opacity: 1 },
  ], { duration: 1100, easing: 'linear' });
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
  ], { duration: 1100, easing: 'linear' }).finished.catch(() => {}).finally(() => beam.remove());
  open.finished.catch(() => {}).then(() => {
    el.animate([
      { transform: 'translateX(0) skewX(0)' },
      { transform: 'translateX(2px) skewX(.5deg)', offset: .25 },
      { transform: 'translateX(-1.5px) skewX(-.35deg)', offset: .5 },
      { transform: 'translateX(.8px) skewX(.15deg)', offset: .75 },
      { transform: 'translateX(0) skewX(0)' },
    ], { duration: 380, easing: 'ease-out' });
    // warm-up: the tube brightens to its normal level
    el.animate([{ filter: 'brightness(.55) blur(.5px)' }, { filter: 'brightness(1) blur(0)' }], { duration: 1500, easing: 'ease-out', fill: 'forwards' });
  });
  return new Promise((r) => setTimeout(r, 750));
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
  ], { duration: 420, easing: 'linear' }).finished.catch(() => {}).finally(() => frame.classList.remove('powering'));
}

/** The BIOS screen on a tube that comes on, on black; then the switch to the system. */
async function bootAndSwitch(frame) {
  const black = document.createElement('div');
  black.className = 'crt-off'; black.setAttribute('aria-hidden', 'true'); black.style.opacity = '1';
  black.style.pointerEvents = 'auto'; // nothing underneath is clickable while the BIOS runs
  document.body.append(black);
  await bootScreen({ powerUp: tubeOn });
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
  document.body.append(off, dot);
  const ease = 'cubic-bezier(.5,0,.75,0)';
  // 1. collapse vertically to a bright line (0.32 s)
  await frame.animate([
    { transform: 'scale(1, 1)', filter: 'brightness(1)' },
    { transform: 'scale(1, .004)', filter: 'brightness(2.2)' },
  ], { duration: 320, easing: ease, fill: 'forwards' }).finished;
  off.style.opacity = '1';
  // 2. the line shrinks to a dot (0.2 s), 3. the dot glows and fades (0.3 s)
  const shrink = frame.animate([
    { transform: 'scale(1, .004)', opacity: 1 },
    { transform: 'scale(0, .004)', opacity: 0 },
  ], { duration: 200, easing: ease, fill: 'forwards' });
  dot.animate([{ opacity: 0 }, { opacity: 1, offset: .35 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
  await shrink.finished;
  await new Promise((r) => setTimeout(r, 300));
  // 4. black, reset the session underneath
  await reset();
  await new Promise((r) => setTimeout(r, 120));
  frame.getAnimations().forEach((a) => a.cancel());
  off.remove(); dot.remove();
  // 5. the boot screen, then power-on
  await bootAndSwitch(frame);
}
