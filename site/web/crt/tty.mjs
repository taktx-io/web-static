// The bare 80×25 terminal of `mode 80x25`: nothing but 25 rows of 80 characters.
// It is a visual mirror. The real page (documents, prompt input, status line) stays in the DOM,
// visually hidden, so screen readers, focus, typing, IME, paste and history keep working exactly as
// before; this layer is aria-hidden and only draws:
//   - the output, formatted as wrapped text (ttyformat.mjs), scrolling up like a real terminal;
//   - the prompt right after the last line, with the typed text and a block cursor;
//   - in `less`, a page of text with the less status line in reverse video on row 25.
// Clicking a command, file or link in the text activates the original element, so the mouse still
// works. Any other click focuses the prompt.

import { formatOutput, hardWrap } from './ttyformat.mjs';

const COLS = 80, ROWS = 25;

export function createTty({ input, output, promptLabel, lang }) {
  const root = document.createElement('div');
  root.className = 'tty';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = '<div class="tty-scroll"><div class="tty-lines"></div><div class="tty-prompt"></div><div class="tty-note"></div></div><div class="tty-bar" hidden></div>';
  const scroller = root.querySelector('.tty-scroll');
  const linesEl = root.querySelector('.tty-lines');
  const promptEl = root.querySelector('.tty-prompt');
  const noteEl = root.querySelector('.tty-note');
  const barEl = root.querySelector('.tty-bar');
  document.body.append(root);

  let refs = [];
  let ascii = new Map();
  fetch(`/assets/vfs.${lang}.json`).then((r) => r.json()).then((m) => {
    ascii = new Map((m.images ?? []).map((i) => [i.path, i.ascii]));
    schedule(true);
  }).catch(() => {});

  const row = () => parseFloat(getComputedStyle(root).lineHeight) || 20;
  const paging = () => output.classList.contains('paging');

  // Every character must be exactly one cell. IBM Plex Mono covers what the site prints, but a
  // character it lacks comes from a fallback font whose width differs per system (or is an emoji);
  // such characters are put in a fixed one-cell box. Widths are measured once per character.
  const measure = document.createElement('canvas').getContext('2d');
  const widths = new Map();
  const fits = (ch) => {
    if (ch < '\u0100') return true;
    if (!widths.has(ch)) {
      measure.font = `400 100px ${getComputedStyle(root).fontFamily}`;
      widths.set(ch, Math.abs(measure.measureText(ch).width - measure.measureText('0').width) < 0.5);
    }
    return widths.get(ch);
  };
  function fill(span, text) {
    let run = '';
    for (const ch of text) {
      if (fits(ch)) { run += ch; continue; }
      if (run) { span.append(run); run = ''; }
      const cell = document.createElement('span'); cell.className = 'tty-cell'; cell.textContent = ch;
      span.append(cell);
    }
    if (run) span.append(run);
  }

  function draw(target, lines) {
    const frag = document.createDocumentFragment();
    for (const l of lines) {
      const div = document.createElement('div');
      div.className = 'tty-line';
      for (const s of l) {
        const span = document.createElement('span');
        fill(span, s.t);
        if (s.c) span.className = `tc-${s.c}`;
        if (s.ref) { span.dataset.ref = String(refs.length); refs.push(s.ref); span.classList.add('tty-ref'); }
        div.append(span);
      }
      if (!l.length) div.textContent = ' ';
      frag.append(div);
    }
    target.replaceChildren(frag);
  }

  let starts = [];
  let lastCount = 0;
  function renderOutput(scrollToNew) {
    refs = [];
    const f = formatOutput(output, { width: COLS, ascii: (p) => ascii.get(p) });
    starts = f.starts;
    draw(linesEl, f.lines);
    const isPaging = paging();
    barEl.hidden = !isPaging;
    promptEl.hidden = isPaging;
    noteEl.hidden = isPaging;
    root.classList.toggle('tty-paging', isPaging);
    if (isPaging) {
      barEl.textContent = (document.querySelector('.pager-bar')?.textContent ?? '').slice(0, COLS);
      scroller.scrollTop = 0;
    } else if (scrollToNew || starts.length !== lastCount) {
      // Like the normal view: the start of the newest output at the top, or the end if it all fits.
      const first = starts[starts.length - 1] ?? 0;
      scroller.scrollTop = Math.min(first * row(), scroller.scrollHeight);
    }
    lastCount = starts.length;
  }

  function renderPrompt() {
    if (paging()) return;
    const label = promptLabel.textContent;
    const value = input.value;
    const at = Math.min(input.selectionStart ?? value.length, value.length);
    const segs = [{ t: `${label} `, c: 'prompt' }, { t: value.slice(0, at) }, { t: value[at] ?? ' ', c: 'cursor' }, { t: value.slice(at + 1) }];
    refs = refs.slice(0); // prompt has no clickable text
    draw(promptEl, hardWrap(segs.filter((s) => s.t), COLS));
    root.classList.toggle('tty-focused', document.activeElement === input);
  }

  function toBottom() { scroller.scrollTop = scroller.scrollHeight; }

  let pending = 0; let pendingScroll = false;
  function schedule(scrollToNew = false) {
    pendingScroll ||= scrollToNew;
    if (pending) return;
    pending = requestAnimationFrame(() => { pending = 0; renderOutput(pendingScroll); pendingScroll = false; renderPrompt(); });
  }

  const mo = new MutationObserver(() => schedule());
  mo.observe(output, { childList: true, subtree: true, characterData: true });
  const moLabel = new MutationObserver(() => renderPrompt());
  moLabel.observe(promptLabel, { childList: true, characterData: true, subtree: true });

  const onInput = () => { noteEl.replaceChildren(); renderPrompt(); toBottom(); };
  const onCaret = () => renderPrompt();
  input.addEventListener('input', onInput);
  for (const ev of ['keyup', 'select', 'caretmove', 'focus', 'blur']) input.addEventListener(ev, onCaret);
  document.addEventListener('selectionchange', onCaret);

  // Tab completion lists print under the prompt, as a shell does.
  const onCompletions = (e) => {
    const list = e.detail?.options ?? [];
    draw(noteEl, list.length ? hardWrap([{ t: list.join('  '), c: 'meta' }], COLS) : []);
    toBottom();
  };
  document.addEventListener('terminal:completions', onCompletions);

  // less: page through the text by rows; q and Escape still go to the terminal, which closes it.
  const onKey = (e) => {
    if (!paging()) {
      if (e.target === input && !e.ctrlKey && !e.metaKey && e.key.length === 1) toBottom();
      return;
    }
    const page = (ROWS - 2) * row();
    const moves = { ' ': page, PageDown: page, b: -page, PageUp: -page, j: row(), ArrowDown: row(), k: -row(), ArrowUp: -row() };
    if (e.key in moves) scroller.scrollTop += e.shiftKey && e.key === ' ' ? -page : moves[e.key];
    else if (e.key === 'g' || e.key === 'Home') scroller.scrollTop = 0;
    else if (e.key === 'G' || e.key === 'End') toBottom();
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  document.addEventListener('keydown', onKey, true);

  // The normal view moves focus to the opened document after a click; on the text screen the prompt
  // is the only place to be (the pager keeps its own focus for its keys).
  const onFocus = (e) => {
    const t = e.target;
    if (t === input || t.closest?.('.pager, dialog, .guru')) return;
    if (t.id === 'content' || t === output || t === document.body) setTimeout(() => input.focus({ preventScroll: true }));
  };
  document.addEventListener('focusin', onFocus);

  root.addEventListener('click', (e) => {
    const span = e.target.closest('.tty-ref');
    if (span && !window.getSelection()?.toString()) { refs[Number(span.dataset.ref)]?.click(); return; }
    if (!window.getSelection()?.toString()) input.focus({ preventScroll: true });
  });

  renderOutput(true);
  renderPrompt();
  input.focus({ preventScroll: true });
  toBottom();
  renderOutput(true);

  return {
    root,
    destroy() {
      mo.disconnect(); moLabel.disconnect();
      input.removeEventListener('input', onInput);
      for (const ev of ['keyup', 'select', 'caretmove', 'focus', 'blur']) input.removeEventListener(ev, onCaret);
      document.removeEventListener('selectionchange', onCaret);
      document.removeEventListener('terminal:completions', onCompletions);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
      if (pending) cancelAnimationFrame(pending);
      root.remove();
    },
  };
}
