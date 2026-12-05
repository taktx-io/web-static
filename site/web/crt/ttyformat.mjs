// Text-mode formatter for `mode 80x25`: turns the terminal output (the same pre-rendered documents
// and command blocks the normal view shows) into lines of at most 80 characters, as a real terminal
// would print them. A line is an array of segments { t, c?, ref? }: text, a style name, and the
// original element a click on that text should activate (links, commands, files).
//
// Documents are word-wrapped with hanging indents; headings become upper case with an underline;
// command and directory listings become two columns; tables are laid out in fixed-width columns;
// images become ASCII art (built at build time, looked up by path).

const BLOCK = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'NAV', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'PRE', 'BLOCKQUOTE', 'TABLE', 'FIGURE', 'FIGCAPTION', 'HEADER', 'FOOTER', 'ASIDE', 'DL', 'DT', 'DD', 'HR', 'DETAILS']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IMG', 'PICTURE', 'SOURCE', 'SVG', 'DIALOG']);

const isBlock = (n) => n.nodeType === 1 && (BLOCK.has(n.tagName) || n.classList.contains('command-tile')
  || n.classList.contains('route') || n.classList.contains('file'));
const hasBlockChild = (el) => [...el.children].some(isBlock);
const textOf = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Style of an inline element, inheriting from its parent. */
function styleOf(el, parent) {
  const st = { ...parent };
  const cl = el.classList;
  if (el.matches('a[href], [data-cmd], a[data-vpath]')) { st.ref = el; st.c = 'link'; }
  if (el.tagName === 'STRONG' || el.tagName === 'B') st.c = st.ref ? 'link' : 'strong';
  else if (el.tagName === 'CODE' || el.tagName === 'KBD') st.c = st.ref ? 'link' : 'code';
  else if (el.tagName === 'EM' || el.tagName === 'I') st.c = st.c ?? 'em';
  if (cl.contains('prompt-user')) st.c = 'meta';
  else if (cl.contains('prompt')) st.c = 'prompt';
  else if (cl.contains('cmd')) st.c = 'strong';
  else if (cl.contains('hl')) st.c = 'h1';
  for (const k of ['dir', 'file', 'image', 'meta', 'err', 'strong', 'hit', 'art']) if (cl.contains(`t-${k}`)) st.c = st.ref ? 'link' : k;
  if (cl.contains('t-dir') && st.ref) st.c = 'dir';
  return st;
}

/** Inline content as segments. With pre, whitespace is kept as is. */
function inline(node, st = {}, out = [], pre = false) {
  for (const n of node.childNodes) {
    if (n.nodeType === 3) {
      const t = pre ? n.data : n.data.replace(/\s+/g, ' ');
      if (t) out.push({ t, c: st.c, ref: st.ref });
    } else if (n.nodeType === 1) {
      if (SKIP.has(n.tagName) || n.hidden || n.getAttribute('aria-hidden') === 'true' && !n.closest('.glyph')) continue;
      if (n.tagName === 'BR') { out.push({ t: '\n' }); continue; }
      const s = styleOf(n, st);
      if (n.classList.contains('status')) { out.push({ t: '[', c: 'meta' }); inline(n, { ...s, c: 'meta' }, out, pre); out.push({ t: ']', c: 'meta' }); }
      else inline(n, s, out, pre);
    }
  }
  return out;
}

const trimSegs = (segs) => {
  const out = segs.map((s) => ({ ...s }));
  while (out.length && !out[0].t.trim()) out.shift();
  while (out.length && !out[out.length - 1].t.trim()) out.pop();
  if (out.length) { out[0].t = out[0].t.replace(/^\s+/, ''); out[out.length - 1].t = out[out.length - 1].t.replace(/\s+$/, ''); }
  return out;
};

/** Merge neighbouring segments with the same style and target. */
function merge(line) {
  const out = [];
  for (const s of line) {
    if (!s.t) continue;
    const last = out[out.length - 1];
    if (last && last.c === s.c && last.ref === s.ref) last.t += s.t; else out.push({ ...s });
  }
  return out;
}
export const lineLength = (line) => line.reduce((n, s) => n + s.t.length, 0);

/**
 * Word-wrap segments to `width`. The first line starts with `first` (a string or segments), later
 * lines with `indent` spaces. Words longer than a line are split.
 */
export function wrap(segs, width, { first = '', indent = 0 } = {}) {
  const firstSegs = typeof first === 'string' ? (first ? [{ t: first }] : []) : first;
  const lines = [];
  let cur = [...firstSegs]; let len = lineLength(cur); let lineStart = len; let pendingSpace = null;
  const newLine = () => { lines.push(merge(cur)); cur = indent ? [{ t: ' '.repeat(indent) }] : []; len = indent; lineStart = indent; pendingSpace = null; };
  const words = [];
  for (const s of trimSegs(segs)) {
    for (const part of s.t.split(/(\s+)/)) {
      if (!part) continue;
      if (part.includes('\n')) words.push({ br: true });
      else if (/^\s+$/.test(part)) words.push({ space: true, c: s.c, ref: s.ref });
      else words.push({ t: part, c: s.c, ref: s.ref });
    }
  }
  for (const w of words) {
    if (w.br) { newLine(); continue; }
    if (w.space) { if (len > lineStart) pendingSpace = w; continue; }
    let word = w.t;
    const sp = pendingSpace ? 1 : 0;
    if (len + sp + word.length > width && len > lineStart) newLine();
    else if (pendingSpace) { const same = pendingSpace.ref && pendingSpace.ref === w.ref; cur.push({ t: ' ', c: same ? w.c : undefined, ref: same ? w.ref : undefined }); len += 1; }
    pendingSpace = null;
    while (len + word.length > width) {
      const room = Math.max(1, width - len);
      cur.push({ t: word.slice(0, room), c: w.c, ref: w.ref }); word = word.slice(room); newLine();
    }
    if (word) { cur.push({ t: word, c: w.c, ref: w.ref }); len += word.length; }
  }
  if (len > lineStart || !lines.length) lines.push(merge(cur));
  return lines;
}

/** Hard-wrap pre-formatted segments (whitespace kept) at `width` characters. */
export function hardWrap(segs, width) {
  const lines = []; let cur = []; let len = 0;
  for (const s of segs) {
    for (const [i, part] of s.t.split('\n').entries()) {
      if (i > 0) { lines.push(merge(cur)); cur = []; len = 0; }
      let t = part;
      while (len + t.length > width) {
        const room = width - len;
        cur.push({ ...s, t: t.slice(0, room) }); lines.push(merge(cur)); cur = []; len = 0; t = t.slice(room);
      }
      if (t) { cur.push({ ...s, t }); len += t.length; }
    }
  }
  lines.push(merge(cur));
  return lines;
}

/** Segments from character `from` to `to` (exclusive). */
function sliceSegs(segs, from, to = Infinity) {
  const out = []; let pos = 0;
  for (const s of segs) {
    const a = Math.max(from, pos), b = Math.min(to, pos + s.t.length);
    if (b > a) out.push({ ...s, t: s.t.slice(a - pos, b - pos) });
    pos += s.t.length;
  }
  return out;
}

/**
 * One line of command output. If it is too long, the part from its last column on (the text after
 * the last run of two or more spaces, as in ls -l) is word-wrapped and indented to that column, so
 * tables keep their shape; otherwise a hanging indent of two.
 */
export function termLine(segs, width) {
  const text = segs.map((s) => s.t).join('');
  if (text.length <= width) return [merge(segs)];
  if (text.includes('\n')) return hardWrap(segs, width);
  let indent = 0;
  for (const m of text.matchAll(/ {2,}/g)) if (m.index + m[0].length <= width - 16) indent = m.index + m[0].length;
  if (!indent) indent = Math.min((text.match(/^ */)[0].length) + 2, 8);
  return wrap(sliceSegs(segs, indent), width, { first: sliceSegs(segs, 0, indent), indent });
}

const pad = (n) => (n > 0 ? [{ t: ' '.repeat(n) }] : []);
const prefixed = (lines, prefix, c) => lines.map((l) => (l.length ? [{ t: prefix, c }, ...l] : [{ t: prefix.trimEnd(), c }]));

/** Width of the left column for a group: the longest left text plus two, within bounds. */
const colWidth = (lefts, min = 12, max = 30) => Math.min(max, Math.max(min, ...lefts.map((l) => l.length + 2)));

/** Two columns: left (fixed width), right wrapped next to it with a hanging indent. */
function twoCol(out, left, right, leftW, width) {
  const l = trimSegs(left); const ll = lineLength(l);
  if (ll > leftW - 2) {
    out.push(...wrap(l, width));
    if (right.length) out.push(...prefixed(wrap(right, width - leftW), ' '.repeat(leftW)));
    return;
  }
  const rightLines = right.length ? wrap(right, width - leftW) : [[]];
  out.push(merge([...l, ...pad(leftW - ll), ...rightLines[0]]));
  for (const r of rightLines.slice(1)) out.push([{ t: ' '.repeat(leftW) }, ...r]);
}

function gap(out) { if (out.length && out[out.length - 1].length) out.push([]); }

function table(el, width, out) {
  const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map((cell) => ({
    segs: trimSegs(inline(cell, cell.tagName === 'TH' ? { c: 'meta' } : (cell.cellIndex === 0 ? { c: 'strong' } : {}))),
  })));
  if (!rows.length) return;
  const n = Math.max(...rows.map((r) => r.length));
  const widths = Array.from({ length: n }, (_, i) => Math.max(1, ...rows.map((r) => (r[i] ? lineLength(r[i].segs) : 0))));
  const total = () => widths.reduce((a, b) => a + b, 0) + 2 * (n - 1);
  // Short columns (dates, names up to 20 characters) keep their width; long columns give way first.
  const floor = widths.map((w) => (w > 20 ? 12 : w));
  while (total() > width) {
    let i = -1;
    widths.forEach((w, k) => { if (w > floor[k] && (i < 0 || w > widths[i])) i = k; });
    if (i < 0) i = widths.indexOf(Math.max(...widths));
    if (widths[i] <= 6) break;
    widths[i] -= 1;
  }
  for (const r of rows) {
    const cells = widths.map((w, i) => (r[i] ? wrap(r[i].segs, w) : [[]]));
    const h = Math.max(...cells.map((c) => c.length));
    for (let k = 0; k < h; k++) {
      const line = [];
      cells.forEach((c, i) => {
        const part = c[k] ?? [];
        line.push(...part);
        if (i < n - 1) line.push(...pad(widths[i] - lineLength(part) + 2));
      });
      out.push(merge(line));
    }
  }
}

/**
 * @param {Element} el
 * @param {number} width
 * @param {Array} out          lines (appended to)
 * @param {{ ascii: (vpath: string) => string[]|undefined }} ctx
 */
function block(el, width, out, ctx) {
  if (el.nodeType !== 1 || SKIP.has(el.tagName) || el.hidden) return;
  const tag = el.tagName; const cl = el.classList;
  // The bare terminal shows an answer and its sources line; the stage beside it (ADR 0010) and the
  // podium's "what this is about" rows (the same documents again) are for the full screen.
  if (cl.contains('scene') || cl.contains('ai-related')) return;

  if (cl.contains('executed')) { out.push(...wrap(inline(el), width)); return; }
  if (cl.contains('term-out')) {
    for (const row of el.children) out.push(...termLine(inline(row, {}, [], true), width));
    return;
  }
  if (cl.contains('term-block') || cl.contains('pager')) { for (const c of el.children) block(c, width, out, ctx); gap(out); return; }
  if (/^H[1-6]$/.test(tag)) {
    gap(out);
    const level = Number(tag[1]);
    const segs = inline(el, { c: level === 1 ? 'h1' : 'strong' }).map((s) => ({ ...s, t: level <= 2 ? s.t.toUpperCase() : s.t }));
    const lines = wrap(segs, width);
    out.push(...lines);
    if (level <= 2) out.push([{ t: (level === 1 ? '=' : '-').repeat(Math.min(width, Math.max(...lines.map(lineLength)))), c: 'meta' }]);
    out.push([]);
    return;
  }
  if (tag === 'HR') { out.push([{ t: '-'.repeat(width), c: 'meta' }]); return; }
  if (tag === 'PRE') {
    for (const l of hardWrap(inline(el, { c: 'code' }, [], true), width - 2)) out.push([{ t: '  ' }, ...l]);
    gap(out);
    return;
  }
  if (tag === 'TABLE') { table(el, width, out); gap(out); return; }
  if (tag === 'BLOCKQUOTE') {
    const sub = []; for (const c of el.children) block(c, width - 2, sub, ctx);
    while (sub.length && !sub[sub.length - 1].length) sub.pop();
    out.push(...prefixed(sub, '> ', 'link')); gap(out);
    return;
  }
  if (tag === 'UL' || tag === 'OL') {
    [...el.children].forEach((li, i) => {
      const marker = tag === 'OL' ? `${i + 1}. ` : '- ';
      const own = []; const nested = [];
      for (const n of li.childNodes) (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL') ? nested : own).push(n);
      const segs = []; for (const n of own) { if (n.nodeType === 3) segs.push({ t: n.data.replace(/\s+/g, ' ') }); else if (n.nodeType === 1) { if (n.classList.contains('desc') && segs.length) segs.push({ t: ' — ' }); if (n.classList.contains('status')) { segs.push({ t: '[', c: 'meta' }); inline(n, { c: 'meta' }, segs); segs.push({ t: ']', c: 'meta' }); } else inline(n, styleOf(n, {}), segs); } }
      out.push(...wrap(segs, width, { first: [{ t: marker, c: 'link' }], indent: marker.length }));
      for (const nl of nested) { const sub = []; block(nl, width - marker.length, sub, ctx); while (sub.length && !sub[sub.length - 1].length) sub.pop(); out.push(...prefixed(sub, ' '.repeat(marker.length))); }
    });
    gap(out);
    return;
  }
  if (tag === 'FIGURE' && cl.contains('stage-fig')) {
    // A diagram or chart from content: 80 columns cannot draw it, so its title, notes, data and source.
    out.push(...wrap([{ t: el.querySelector('svg title')?.textContent ?? '', c: 'strong' }], width));
    for (const li of el.querySelectorAll('.fig-notes li')) out.push(...wrap([{ t: textOf(li) }], width, { first: [{ t: '- ', c: 'link' }], indent: 2 }));
    const t = el.querySelector('.fig-data table'); if (t) table(t, width, out);
    const cap = el.querySelector('figcaption');
    if (cap) out.push(...wrap(inline(cap, { c: 'meta' }), width));
    gap(out);
    return;
  }
  if (tag === 'FIGURE') {
    const link = el.querySelector('[data-cmd^="view "]');
    const vpath = link?.dataset.cmd.split(/\s+/)[1]?.replace(/^~\//, '');
    const art = vpath ? ctx.ascii(vpath) : null;
    if (art) for (const l of art) out.push(l ? [{ t: '  ' }, { t: l, c: 'art', ref: link }] : []);
    const cap = el.querySelector('figcaption');
    if (cap) out.push(...wrap(inline(cap, { c: 'meta' }), width, { first: '  ', indent: 2 }));
    gap(out);
    return;
  }
  if (cl.contains('commands')) {
    const tiles = [...el.querySelectorAll('.command-tile')];
    const w = colWidth(tiles.map((t) => textOf(t.querySelector('code'))), 12, 30);
    for (const tile of tiles) {
      const st = styleOf(tile, {});
      twoCol(out, [{ t: textOf(tile.querySelector('code')), c: 'link', ref: st.ref }], trimSegs(inline(tile.querySelector('.desc') ?? document.createElement('span'))), w, width);
    }
    gap(out);
    return;
  }
  if (cl.contains('routes')) {
    const routes = [...el.querySelectorAll('.route')];
    const w = colWidth(routes.map((r) => textOf(r.querySelector('strong'))), 12, 28);
    for (const r of routes) {
      twoCol(out, [{ t: textOf(r.querySelector('strong')), c: 'link', ref: r }], trimSegs(inline(r.querySelector('span') ?? document.createElement('span'))), w, width);
    }
    gap(out);
    return;
  }
  if (cl.contains('directory')) {
    // name | title, with the description on the following lines of the same column
    const files = [...el.querySelectorAll('.file')];
    const w = colWidth(files.map((f) => textOf(f.querySelector('.name'))), 12, 30);
    for (const f of files) {
      const name = textOf(f.querySelector('.name'));
      const desc = f.querySelector('.desc');
      const title = desc?.querySelector('strong');
      const rest = desc ? [...desc.childNodes].filter((n) => n !== title) : [];
      const right = [...(title ? [{ t: textOf(title), c: 'strong' }, { t: '\n' }] : [])];
      for (const n of rest) { if (n.nodeType === 3) right.push({ t: n.data.replace(/\s+/g, ' ') }); else inline(n, styleOf(n, {}), right); }
      twoCol(out, [{ t: name, c: name.endsWith('/') ? 'dir' : 'link', ref: f }], right, w, width);
    }
    gap(out);
    return;
  }
  if (tag === 'DL') {
    // man-page style: the term, then its description indented by four
    for (const c of el.children) {
      if (c.tagName === 'DT') { gap(out); out.push(...wrap(inline(c, { c: 'strong' }), width)); continue; }
      if (c.tagName !== 'DD') continue;
      const sub = [];
      for (const p of c.children) {
        if (p.classList.contains('examples')) { for (const code of p.querySelectorAll('code')) sub.push([{ t: textOf(code), c: 'code' }]); continue; }
        block(p, width - 4, sub, ctx);
      }
      while (sub.length && !sub[sub.length - 1].length) sub.pop();
      out.push(...prefixed(sub, '    '));
    }
    gap(out);
    return;
  }
  if (cl.contains('ctas')) {
    const items = [...el.querySelectorAll('.cta')];
    const w = colWidth(items.map((a) => `› ${textOf(a.querySelector('.cta-label'))}`), 12, 40);
    for (const a of items) {
      twoCol(out, [{ t: `› ${textOf(a.querySelector('.cta-label'))}`, c: a.classList.contains('primary') ? 'h1' : 'link', ref: a }], [{ t: textOf(a.querySelector('.cta-cmd')), c: 'meta' }], w, width);
    }
    gap(out);
    return;
  }
  if (cl.contains('ask-examples')) {
    for (const a of el.querySelectorAll('.ask-example')) out.push(...wrap([{ t: textOf(a), c: 'link', ref: a }], width, { first: [{ t: '? ', c: 'h1' }], indent: 2 }));
    gap(out);
    return;
  }
  if (cl.contains('plain-actions')) {
    const segs = [];
    for (const a of el.querySelectorAll('a')) { if (segs.length) segs.push({ t: '  ' }); segs.push({ t: `[ ${textOf(a)} ]`, c: 'link', ref: a }); }
    out.push(...wrap(segs, width)); gap(out);
    return;
  }
  if (cl.contains('table-wrap')) { const t = el.querySelector('table'); if (t) { table(t, width, out); gap(out); } return; }
  if (!hasBlockChild(el)) {
    const segs = inline(el, cl.contains('kicker') ? { c: 'meta' } : {});
    if (trimSegs(segs).length) { out.push(...wrap(segs, width)); if (tag !== 'LI') gap(out); }
    return;
  }
  for (const c of el.children) block(c, width, out, ctx);
}

/**
 * Format the whole terminal output.
 * @returns {{ lines: Array<Array<{t: string, c?: string, ref?: Element}>>, starts: number[] }}
 *   starts: the first line of each top-level item (command block or document), to scroll to.
 */
export function formatOutput(output, { width = 80, ascii = () => null } = {}) {
  const lines = []; const starts = [];
  let prev = null;
  for (const child of output.children) {
    // A document is its command line plus the article: one item.
    if (!prev?.classList.contains('executed')) starts.push(lines.length);
    block(child, width, lines, { ascii });
    prev = child;
  }
  while (lines.length && !lines[lines.length - 1].length) lines.pop();
  return { lines, starts };
}
