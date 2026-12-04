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
//   interference now and then a short disturbance: sync slip, static, a brightness dip, a rolling band
//
// mode 80x25 keeps its own settings (taktx.display.80x25), all on by default: switching the effects
// off in the normal layout does not make the bare terminal bare of its tube as well, and `display`
// typed in 80x25 changes the 80x25 settings only. textmode.mjs announces the switch (crt:textmode).
//
// prefers-reduced-motion turns off everything that moves (cursor blink, persistence, power-on, interference),
// whatever the stored setting says. Static effects (scanlines, glow, glass) stay as set; the glass's
// moving parts (hum bar, grain) stop with reduced motion in CSS.

const KEYS = { normal: 'taktx.display', '80x25': 'taktx.display.80x25' };
const DEFAULTS = { effects: true, scanlines: true, glow: true, cursor: true, persistence: true, glass: true, interference: true };
const MOVING = ['cursor', 'persistence', 'interference'];

const read = (key) => {
  try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(key)) ?? {}) }; } catch { return { ...DEFAULTS }; }
};
const write = (key, s) => { try { localStorage.setItem(key, JSON.stringify(s)); } catch { /* keep in memory */ } };

export function createSettings(root = document.documentElement) {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const stored = { normal: read(KEYS.normal), '80x25': read(KEYS['80x25']) };
  const profile = () => (root.classList.contains('textmode') ? '80x25' : 'normal');
  const listeners = new Set();

  /** What is actually active right now. */
  const active = () => {
    const reduced = !!motion?.matches;
    const p = profile(); const st = stored[p];
    const out = { reducedMotion: reduced, profile: p };
    for (const k of Object.keys(DEFAULTS)) {
      out[k] = k === 'effects' ? st.effects : st.effects && st[k] && !(reduced && MOVING.includes(k));
    }
    return out;
  };

  const apply = () => {
    const a = active();
    root.classList.toggle('crt', a.effects);
    for (const k of ['scanlines', 'glow', 'cursor', 'persistence', 'glass', 'interference']) root.classList.toggle(`crt-${k}`, a[k]);
    for (const fn of listeners) fn(a);
  };

  motion?.addEventListener?.('change', apply);
  document.addEventListener('crt:textmode', apply);
  apply();

  return {
    active,
    set(changes) { const p = profile(); stored[p] = { ...stored[p], ...changes }; write(KEYS[p], stored[p]); apply(); },
    onChange(fn) { listeners.add(fn); },
  };
}
