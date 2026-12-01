// Boot screen + power-on (once per session) and the virtual reboot cycle, all purely visual.
// Content is in the page from the start. The boot screen covers it for about 2 s and any key, click
// or tap skips it; the power-on never blocks anything.

import { bootScreen } from './boot.mjs';

const SESSION_KEY = 'taktx.powered';

const once = () => {
  try { if (sessionStorage.getItem(SESSION_KEY)) return false; sessionStorage.setItem(SESSION_KEY, '1'); return true; } catch { return false; }
};

function openingMask() {
  let el = document.querySelector('.crt-open');
  if (!el) {
    el = document.createElement('div');
    el.className = 'crt-open';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<i class="top"></i><i class="bottom"></i><i class="beam"></i>';
    document.body.append(el);
  }
  return el;
}

/** First load of a session: boot screen, then power-on. */
export async function startUp(frame, settings) {
  if (!settings.active().persistence || !once()) { document.documentElement.classList.remove('boot'); return; }
  await bootScreen();
  await powerOn(frame, settings, { force: true });
}

export function powerOn(frame, settings, { force = false } = {}) {
  if (!settings.active().persistence || (!force && !once())) return Promise.resolve();
  const line = openingMask();
  frame.classList.remove('powering');
  line.classList.remove('opening');
  void frame.offsetWidth;
  frame.classList.add('powering');
  line.classList.add('opening');
  return new Promise((resolve) => {
    const done = () => { frame.classList.remove('powering'); line.classList.remove('opening'); resolve(); };
    line.querySelector('.top').addEventListener('animationend', done, { once: true });
    setTimeout(done, 900);
  });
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
  await bootScreen();
  await powerOn(frame, settings, { force: true });
}
