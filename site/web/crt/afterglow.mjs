// Phosphor persistence: when the screen changes or scrolls, the old image stays briefly at its old
// screen position and decays (brief §3.4).
//
// Cost is bounded: a snapshot is not a clone of the page but only the text of the visible blocks
// (at most MAX_ITEMS), with their position and font, drawn as plain positioned text. No images,
// no ids, no links, nothing focusable; the layer is aria-hidden, inert and pointer-events: none.
// At most MAX_LAYERS layers exist at once; each removes itself when its animation ends.
// Scroll trails are sampled at most every SAMPLE_MS while scrolling and nothing runs otherwise.

const MAX_LAYERS = 3;
const MAX_ITEMS = 160;
const SAMPLE_MS = 56;
const SELECTOR = [
  'h1', 'h2', 'h3', 'p', 'li', 'dt', 'dd', 'pre', 'td', 'th', 'figcaption',
  '.term-line', '.command-tile > *', '.file > *', '.route > *', '.status-list li > *', '.pager-bar',
  'svg text', 'summary', '.cta > *', '.ask-example', 'a.action', '.ai-text', '.related-row > *', '.scene-links > a', '.executed > *',
].join(',');
// Blocks whose children are drawn one by one instead (parts spaced apart by margins or flex gaps).
const SPLIT = '.scene-links, .executed';
const STYLE_PROPS = ['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'textAlign', 'paddingLeft', 'paddingTop'];

/**
 * @param {{screen, output, settings, textScreen?: () => HTMLElement|null}} o
 *   textScreen: the `mode 80x25` text screen while it is shown. The page is then invisible underneath,
 *   so the afterglow follows the text screen instead: its rows in view, drawn inside it.
 */
export function initAfterglow({ screen: pageScreen, output, settings, textScreen = () => null }) {
  const surface = () => {
    const tty = textScreen();
    return tty ? { screen: tty, scroller: tty.querySelector('.tty-scroll'), tty } : { screen: pageScreen, scroller: output, tty: null };
  };
  let candidates = null;
  let lastSample = 0;
  let previous = null;
  let idleTimer = 0;
  let quietUntil = 0;

  const collect = () => {
    const all = [...output.querySelectorAll(SELECTOR)].filter((el) => !el.matches(SPLIT));
    const set = new Set(all);
    // Keep the innermost-but-whole blocks: drop an element if an ancestor is already in the set.
    candidates = all.filter((el) => { for (let p = el.parentElement; p && p !== output; p = p.parentElement) if (set.has(p)) return false; return true; });
  };

  // 80x25: the rows in view (the text screen redraws its rows, so nothing is cached), the prompt and
  // the less status line. At most 27 elements, whatever the length of the document.
  const ttyRows = (tty, scroller) => {
    const lines = tty.querySelector('.tty-lines').children;
    const row = parseFloat(getComputedStyle(tty).lineHeight) || 20;
    const first = Math.max(0, Math.floor(scroller.scrollTop / row));
    return [...Array.prototype.slice.call(lines, first, first + 26), ...tty.querySelectorAll('.tty-prompt, .tty-bar:not([hidden])')];
  };

  const range = document.createRange();
  function snapshot() {
    const { screen, scroller, tty } = surface();
    if (tty) candidates = ttyRows(tty, scroller);
    else if (!candidates) collect();
    const box = screen.getBoundingClientRect();
    const items = [];
    for (const el of candidates) {
      if (items.length >= MAX_ITEMS) break;
      const r = el.getBoundingClientRect();
      if (r.bottom < box.top || r.top > box.bottom || r.width === 0) continue;
      // Laid out but not seen (a closed <details>, visibility hidden): it has a box, so without this
      // check its text would glow where something else is shown.
      if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const text = el.textContent.replace(/\s+\n/g, '\n');
      if (!text.trim()) continue;
      const cs = getComputedStyle(el);
      if (el instanceof SVGElement) {
        // Figure text: the SVG is scaled to its box, so the font is too; one line, at its drawn place.
        const svg = el.ownerSVGElement;
        const scale = svg.getBoundingClientRect().width / (svg.viewBox.baseVal?.width || svg.getBoundingClientRect().width);
        items.push({ text, left: r.left - box.left, top: r.top - box.top, width: r.width + 2, style: {
          fontSize: `${parseFloat(cs.fontSize) * scale}px`, fontWeight: cs.fontWeight, lineHeight: `${r.height}px`,
          letterSpacing: cs.letterSpacing === 'normal' ? 'normal' : `${parseFloat(cs.letterSpacing) * scale}px`, whiteSpace: 'pre' } });
        continue;
      }
      const style = {};
      for (const k of STYLE_PROPS) style[k] = cs[k];
      style.whiteSpace = el.closest('.term-out, pre') ? 'pre-wrap' : cs.whiteSpace;
      // The first line starts where the text does: after a list marker, a ▶, or the padding of an inline
      // badge, none of which the plain copy has.
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.data.trim() ? 1 : 3) });
      const firstText = tw.nextNode();
      let first = null;
      if (firstText) { range.selectNodeContents(firstText); first = [...range.getClientRects()].find((x) => x.width); }
      if (first) style.textIndent = `${first.left - r.left - parseFloat(cs.paddingLeft)}px`;
      items.push({ text, left: r.left - box.left, top: r.top - box.top, width: r.width, style });
    }
    return items;
  }

  function draw(items, cls) {
    if (!items?.length) return;
    const { screen } = surface();
    const layers = screen.querySelectorAll('.afterimage');
    if (layers.length >= MAX_LAYERS) layers[0].remove();
    const layer = document.createElement('div');
    layer.className = `afterimage ${cls}`;
    layer.setAttribute('aria-hidden', 'true');
    layer.inert = true;
    for (const it of items) {
      const d = document.createElement('div');
      Object.assign(d.style, it.style, { left: `${it.left}px`, top: `${it.top}px`, width: `${it.width}px` });
      d.textContent = it.text;
      layer.append(d);
    }
    layer.addEventListener('animationend', () => layer.remove(), { once: true });
    setTimeout(() => layer.remove(), 1200); // safety net when animations do not run
    screen.append(layer);
  }

  const enabled = () => settings.active().persistence && !document.hidden;

  // Screen change: the terminal announces it just before replacing the content.
  document.addEventListener('terminal:beforechange', () => {
    if (!enabled()) { candidates = null; return; }
    draw(snapshot(), 'screen-change');
    candidates = null;
    previous = null;
    quietUntil = performance.now() + 120; // the programmatic scroll to top is part of the change
  });
  document.addEventListener('terminal:changed', () => { candidates = null; previous = null; });

  document.addEventListener('crt:textmode', () => {
    candidates = null; previous = null;
    document.querySelectorAll('.afterimage').forEach((l) => l.remove());
  });

  // Scroll of whichever surface is shown (captured: scroll events do not bubble).
  document.addEventListener('scroll', (e) => {
    if (e.target !== surface().scroller || !enabled()) return;
    const now = performance.now();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { previous = null; }, 160);
    if (now < quietUntil) { previous = null; return; }
    if (!previous) { previous = snapshot(); lastSample = now; return; }
    if (now - lastSample < SAMPLE_MS) return;
    // `previous` holds the text where it was at the last sample: draw it there, then resample.
    draw(previous, 'scroll-trail');
    previous = snapshot();
    lastSample = now;
  }, { capture: true, passive: true });

  // Before the user scrolls, remember where things are, so the first trail is in the right place.
  // (In 80x25 the keys go to the invisible prompt and move the text screen: keydown counts anywhere.)
  for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
    document.addEventListener(ev, (e) => {
      const { screen, tty } = surface();
      const inside = tty ? ev === 'keydown' || screen.contains(e.target) : output.contains(e.target);
      if (!enabled() || previous || !inside) return;
      previous = snapshot(); lastSample = performance.now();
    }, { capture: true, passive: true });
  }

  settings.onChange((a) => { if (!a.persistence) document.querySelectorAll('.afterimage').forEach((l) => l.remove()); });
}
