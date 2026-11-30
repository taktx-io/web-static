// `mode 80x25`: an authentic compact text mode (brief §5 commands, optional easter egg). The terminal
// panel becomes a fixed grid of 80 columns by 25 rows (24 rows of output and the prompt row), with the
// font size chosen so the grid fills the available space. Navigation stays exactly as it is.
// If the window becomes too small for a readable grid, the mode pauses (normal layout) and resumes
// when there is room again. Stored per browser as a convenience.

const KEY = 'taktx.mode';
const COLS = 80, ROWS = 25, LINE = 1.25, ADVANCE = 0.6; // IBM Plex Mono: every glyph is 0.6em wide
const MIN_FONT = 9; // px; below this the grid is not readable
const SCROLLBAR = 10; // px reserved next to the 80 columns

const read = () => { try { return localStorage.getItem(KEY) === '80x25' ? '80x25' : 'auto'; } catch { return 'auto'; } };
const write = (m) => { try { localStorage.setItem(KEY, m); } catch { /* keep in memory */ } };

export function createTextMode({ root = document.documentElement, terminal, bar }) {
  let mode = read();
  let font = 0;

  const measure = () => {
    if (!terminal) return 0;
    const w = terminal.clientWidth - 32 - SCROLLBAR;
    const h = terminal.clientHeight - (bar?.offsetHeight ?? 0) - 24;
    const size = Math.min(w / (COLS * ADVANCE), h / (ROWS * LINE));
    return Math.floor(size * 4) / 4;
  };

  const apply = () => {
    font = measure();
    const on = mode === '80x25' && font >= MIN_FONT;
    root.classList.toggle('textmode', on);
    if (on) root.style.setProperty('--tm-font', `${font}px`); else root.style.removeProperty('--tm-font');
  };

  if (terminal && 'ResizeObserver' in window) new ResizeObserver(apply).observe(terminal);
  else window.addEventListener('resize', apply);
  apply();

  return {
    /** { mode: 'auto'|'80x25', fits: boolean, active: boolean } */
    state() {
      const fits = measure() >= MIN_FONT;
      return { mode, fits, active: mode === '80x25' && fits };
    },
    set(next) { mode = next === '80x25' ? '80x25' : 'auto'; write(mode); apply(); },
  };
}
