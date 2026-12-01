// Display settings for the CRT renderer. Stored per browser (localStorage) as a convenience only:
// when storage is unavailable the defaults apply. Settings become classes on <html>, so every effect
// is plain CSS that can be switched off as a whole.
//
//   effects      master switch for everything below
//   scanlines    fine horizontal lines on the screen
//   glow         soft phosphor bloom on text
//   cursor       blinking block cursor and glow on typed / erased characters
//   persistence  afterglow on screen change, scroll and Enter; also power-on / reboot animation
//   glass        curved glass: darker corners, a faint reflection, fine grain and a slow hum bar
//
// prefers-reduced-motion turns off everything that moves (cursor blink, persistence, power-on),
// whatever the stored setting says. Static effects (scanlines, glow, glass) stay as set; the glass's
// moving parts (hum bar, grain) stop with reduced motion in CSS.

const KEY = 'taktx.display';
const DEFAULTS = { effects: true, scanlines: true, glow: true, cursor: true, persistence: true, glass: true };
const MOVING = ['cursor', 'persistence'];

const read = () => {
  try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY)) ?? {}) }; } catch { return { ...DEFAULTS }; }
};
const write = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* keep in memory */ } };

export function createSettings(root = document.documentElement) {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let stored = read();
  const listeners = new Set();

  /** What is actually active right now. */
  const active = () => {
    const reduced = !!motion?.matches;
    const out = { reducedMotion: reduced };
    for (const k of Object.keys(DEFAULTS)) {
      out[k] = k === 'effects' ? stored.effects : stored.effects && stored[k] && !(reduced && MOVING.includes(k));
    }
    return out;
  };

  const apply = () => {
    const a = active();
    root.classList.toggle('crt', a.effects);
    for (const k of ['scanlines', 'glow', 'cursor', 'persistence', 'glass']) root.classList.toggle(`crt-${k}`, a[k]);
    for (const fn of listeners) fn(a);
  };

  motion?.addEventListener?.('change', apply);
  apply();

  return {
    active,
    set(changes) { stored = { ...stored, ...changes }; write(stored); apply(); },
    onChange(fn) { listeners.add(fn); },
  };
}
