// Phosphor block cursor and typing glow for the prompt.
// The real <input> stays the input: it has focus, selection, IME, paste and screen-reader support.
// This only draws, in an aria-hidden overlay, a block where the caret is and brief glows where
// characters appear or disappear. The native caret is made transparent only while the block shows
// (html.crt-cursor); with effects off or reduced motion the normal caret is back.

const MAX_GLOWS = 8;
const MAX_GLOW_CHARS = 64;

export function initCursor({ input, field, settings }) {
  const layer = document.createElement('div');
  layer.className = 'prompt-phosphor';
  layer.setAttribute('aria-hidden', 'true');
  const caret = document.createElement('span');
  caret.className = 'phosphor-caret';
  layer.append(caret);
  field.append(layer);

  const canvas = document.createElement('canvas');
  const ctx2d = canvas.getContext('2d');
  let font = '';
  let padLeft = 0;
  const refreshMetrics = () => {
    const cs = getComputedStyle(input);
    font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    padLeft = parseFloat(cs.paddingLeft) || 0;
    caret.style.font = font;
    for (const g of layer.querySelectorAll('.prompt-glow')) g.remove();
    place();
  };
  const width = (text) => { ctx2d.font = font; return ctx2d.measureText(text).width; };
  const xAt = (value, index) => padLeft + width(value.slice(0, index)) - input.scrollLeft;

  function place() {
    if (!settings.active().cursor) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    // A selection is shown by the browser; the block would hide it.
    caret.hidden = start !== end;
    const x = xAt(input.value, start);
    caret.style.left = `${Math.max(padLeft, x)}px`;
    const ch = input.value[start];
    caret.style.width = ch ? `${Math.max(width(ch), 4)}px` : '.6em';
    // Restart the blink so the block is fully on right after every movement.
    caret.style.animation = 'none';
    void caret.offsetWidth;
    caret.style.animation = '';
  }

  function glow(text, x, cls) {
    if (!settings.active().cursor || !text) return;
    const glows = layer.querySelectorAll('.prompt-glow');
    if (glows.length >= MAX_GLOWS) glows[0].remove();
    const g = document.createElement('span');
    g.className = `prompt-glow ${cls}`;
    g.textContent = text.slice(0, MAX_GLOW_CHARS);
    g.style.left = `${x}px`;
    g.addEventListener('animationend', () => g.remove(), { once: true });
    layer.append(g);
  }

  // Typed and erased characters: diff the old and new value at the edit point.
  let last = input.value;
  input.addEventListener('input', () => {
    const now = input.value;
    let p = 0;
    while (p < last.length && p < now.length && last[p] === now[p]) p++;
    let q = 0;
    while (q < last.length - p && q < now.length - p && last[last.length - 1 - q] === now[now.length - 1 - q]) q++;
    const removed = last.slice(p, last.length - q);
    const added = now.slice(p, now.length - q);
    if (removed) glow(removed, xAt(last, p), 'erased');
    if (added) glow(added, xAt(now, p), 'typed');
    last = now;
    place();
  });

  // Enter: the executed command lingers at its old position.
  document.addEventListener('terminal:submit', (e) => {
    const value = e.detail?.value ?? '';
    if (value) glow(value, padLeft - input.scrollLeft, 'entered');
    last = '';
    requestAnimationFrame(place);
  });

  for (const ev of ['keyup', 'click', 'focus', 'blur', 'select', 'scroll', 'caretmove']) {
    input.addEventListener(ev, () => { last = input.value; place(); });
  }
  document.addEventListener('selectionchange', () => { if (document.activeElement === input) place(); });
  window.addEventListener('resize', refreshMetrics);
  document.addEventListener('crt:metrics', refreshMetrics);
  if ('ResizeObserver' in window) new ResizeObserver(refreshMetrics).observe(input);
  document.fonts?.ready.then(refreshMetrics);
  settings.onChange(refreshMetrics);
  refreshMetrics();
  return { place };
}
