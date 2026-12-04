// `mode 80x25`: a bare, real terminal (brief §5 commands, optional easter egg). The page is replaced,
// visually, by one screen of 80 columns by 25 rows (tty.mjs), with the font size chosen so it fills
// the window. The real page stays underneath for assistive technology and input.
// If the window becomes too small for a readable grid, the mode pauses (normal layout) and resumes
// when there is room again. Stored per browser as a convenience.

import { createTty } from './tty.mjs';

const KEY = 'taktx.mode';
const COLS = 80, ROWS = 25, LINE = 1.25, ADVANCE = 0.6; // IBM Plex Mono: every glyph is 0.6em wide
const MIN_FONT = 9; // px; below this the grid is not readable

const read = () => { try { return localStorage.getItem(KEY) === '80x25' ? '80x25' : 'auto'; } catch { return 'auto'; } };
const write = (m) => { try { localStorage.setItem(KEY, m); } catch { /* keep in memory */ } };

export function createTextMode({ root = document.documentElement } = {}) {
  let mode = read();
  let font = 0;
  let tty = null;
  const parts = () => ({
    input: document.getElementById('cmd'), output: document.getElementById('output'),
    promptLabel: document.getElementById('prompt-label'), lang: document.body.dataset.lang || 'nl',
  });

  const measure = () => {
    const vv = window.visualViewport;
    const w = (vv?.width ?? window.innerWidth) - 8;
    const h = (vv?.height ?? window.innerHeight) - 8;
    const size = Math.min(w / (COLS * ADVANCE), h / (ROWS * LINE));
    return Math.floor(size * 4) / 4;
  };

  const apply = () => {
    font = measure();
    const on = mode === '80x25' && font >= MIN_FONT;
    const was = root.classList.contains('textmode') ? root.style.getPropertyValue('--tm-font') : '';
    const changed = root.classList.contains('textmode') !== on;
    root.classList.toggle('textmode', on);
    if (on) root.style.setProperty('--tm-font', `${font}px`); else root.style.removeProperty('--tm-font');
    // The prompt's block cursor and glows measure the font: tell them it changed.
    if ((on ? `${font}px` : '') !== was) document.dispatchEvent(new CustomEvent('crt:metrics'));
    const p = parts();
    if (on && !tty && p.input && p.output && p.promptLabel) tty = createTty(p);
    if (!on && tty) { tty.destroy(); tty = null; }
    if (changed) document.dispatchEvent(new CustomEvent('crt:textmode', { detail: { on } }));
  };

  window.addEventListener('resize', apply);
  window.visualViewport?.addEventListener('resize', apply);
  apply();

  return {
    /** { mode: 'auto'|'80x25', fits: boolean, active: boolean } */
    state() {
      const fits = measure() >= MIN_FONT;
      return { mode, fits, active: mode === '80x25' && fits };
    },
    set(next) { mode = next === '80x25' ? '80x25' : 'auto'; write(mode); apply(); },
    /** The text screen while it is shown (for overlays such as the Guru Meditation). */
    screen() { return tty?.root ?? null; },
  };
}
