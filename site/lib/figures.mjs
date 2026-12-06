// Figures for content and the stage (stage plan, phase 1): a `diagram` (boxes on a small grid, arrows
// between neighbours) and a `chart` (horizontal bars). The data is written in the page itself, so a
// figure is public, reviewed content like any other text; nothing here invents a value. Pure and
// DOM-free: the build renders pages with it, and the stage (phase 3) can draw the same items.
//
// Colours are classes (f-*) styled with the site's tokens in shell.css, so print and themes follow.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const CH = 7.8;                 // IBM Plex Mono: 0.6 em per character; at 13 px
const cw = (n, size = 13) => n * size * 0.6;

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const ID = /^[a-z0-9][a-z0-9-]*$/;

// ---------- validation ----------

const NODE_TITLE_MAX = 34; const NODE_LINE_MAX = 40; const NOTE_MAX = 200;

/** @returns {string[]} problems; empty when the spec is valid */
export function checkFigure(kind, spec) {
  const p = [];
  if (!spec || typeof spec !== 'object') return [`${kind}: not a mapping`];
  if (!isStr(spec.id) || !ID.test(spec.id)) p.push(`${kind}: id must be lower-case letters, digits and dashes`);
  if (!isStr(spec.title)) p.push(`${kind} ${spec.id}: title missing`);
  if (!isStr(spec.caption)) p.push(`${kind} ${spec.id}: caption missing (say where the figure comes from)`);
  if (!spec.source || !isStr(spec.source.label) || !isStr(spec.source.href)) p.push(`${kind} ${spec.id}: source { label, href } missing`);
  else if (!/^(\/|https:\/\/)/.test(spec.source.href)) p.push(`${kind} ${spec.id}: source href must be a site path or https`);
  if (kind === 'diagram') p.push(...checkDiagram(spec));
  else if (kind === 'chart') p.push(...checkChart(spec));
  else p.push(`unknown figure kind ${kind}`);
  return p;
}

function checkDiagram(d) {
  const p = []; const at = new Set(); const ids = new Set();
  if (!Array.isArray(d.nodes) || !d.nodes.length) return [`diagram ${d.id}: nodes missing`];
  for (const n of d.nodes) {
    if (!isStr(n.id) || !ID.test(n.id) || ids.has(n.id)) p.push(`diagram ${d.id}: node id "${n.id}" missing, invalid or repeated`);
    ids.add(n.id);
    if (![0, 1].includes(n.col) || !Number.isInteger(n.row) || n.row < 0 || n.row > 5) p.push(`diagram ${d.id}: node ${n.id} needs col 0|1 and row 0–5`);
    if (at.has(`${n.col},${n.row}`)) p.push(`diagram ${d.id}: two nodes at col ${n.col}, row ${n.row}`);
    at.add(`${n.col},${n.row}`);
    if (!isStr(n.kicker) || (n.title !== undefined && !isStr(n.title))) p.push(`diagram ${d.id}: node ${n.id} needs a kicker (and a title or lines)`);
    if (n.title === undefined && !(n.lines ?? []).length) p.push(`diagram ${d.id}: node ${n.id} needs a title or lines`);
    if (isStr(n.title) && n.title.length > NODE_TITLE_MAX) p.push(`diagram ${d.id}: node ${n.id} title longer than ${NODE_TITLE_MAX}`);
    for (const l of n.lines ?? []) if (!isStr(l) || l.length > NODE_LINE_MAX) p.push(`diagram ${d.id}: node ${n.id} line "${l}" empty or longer than ${NODE_LINE_MAX}`);
    const extra = Object.keys(n).filter((k) => !['id', 'col', 'row', 'kicker', 'title', 'lines', 'accent', 'stack', 'dashed'].includes(k));
    if (extra.length) p.push(`diagram ${d.id}: node ${n.id} unknown field(s) ${extra.join(', ')}`);
  }
  for (const e of d.edges ?? []) {
    const a = d.nodes.find((n) => n.id === e.from); const b = d.nodes.find((n) => n.id === e.to);
    if (!a || !b) { p.push(`diagram ${d.id}: edge ${e.from} → ${e.to} names an unknown node`); continue; }
    const vertical = a.col === b.col && Math.abs(a.row - b.row) === 1;
    const horizontal = a.row === b.row && a.col !== b.col;
    if (!vertical && !horizontal) p.push(`diagram ${d.id}: edge ${e.from} → ${e.to} must join neighbours (same column, next row; or same row)`);
    if (e.label !== undefined && (!isStr(e.label) || e.label.length > 38)) p.push(`diagram ${d.id}: edge label "${e.label}" empty or longer than 38`);
  }
  for (const n of d.notes ?? []) if (!isStr(n) || n.length > NOTE_MAX) p.push(`diagram ${d.id}: note empty or longer than ${NOTE_MAX}`);
  return p;
}

function checkChart(c) {
  const p = [];
  if (c.type !== 'bar') p.push(`chart ${c.id}: type must be bar`);
  if (!Array.isArray(c.bars) || !c.bars.length) return [...p, `chart ${c.id}: bars missing`];
  if (typeof c.max !== 'number' || c.max <= 0) p.push(`chart ${c.id}: max must be a positive number`);
  for (const b of c.bars) {
    if (!isStr(b.label) || typeof b.value !== 'number' || b.value < 0) p.push(`chart ${c.id}: every bar needs a label and a value ≥ 0`);
    else if (b.value > c.max) p.push(`chart ${c.id}: bar "${b.label}" is above max`);
    if (!isStr(b.display)) p.push(`chart ${c.id}: bar "${b.label}" needs display (the value as the source writes it)`);
  }
  for (const t of c.ticks ?? []) if (typeof t !== 'number' || t < 0 || t > c.max) p.push(`chart ${c.id}: tick ${t} outside 0…max`);
  return p;
}

// ---------- rendering ----------

const text = (x, y, s, cls, anchor) => `<text x="${x}" y="${y}" class="${cls}"${anchor ? ` text-anchor="${anchor}"` : ''}>${esc(s)}</text>`;

/** The figure as an inline SVG (no wrapper). `ids` prefix element ids so a page can hold several. */
export function renderSvg(kind, spec, lang = 'en') {
  return kind === 'diagram' ? diagramSvg(spec) : chartSvg(spec, lang);
}

function diagramSvg(d) {
  const COLW = 340, GAP = 170, X0 = 30, TOP = 24, ROWGAP = 64;
  const h = (n) => (n.title ? 64 : 42) + 18 * (n.lines?.length ?? 0);
  const rows = Math.max(...d.nodes.map((n) => n.row)) + 1;
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(0, ...d.nodes.filter((n) => n.row === r).map(h)));
  const rowY = rowH.reduce((acc, hh, i) => { acc.push(i ? acc[i - 1] + rowH[i - 1] + ROWGAP : TOP); return acc; }, []);
  const pos = (n) => ({ x: X0 + n.col * (COLW + GAP), y: rowY[n.row], w: COLW, h: h(n) });
  const W = X0 * 2 + COLW * 2 + GAP + 20; const H = rowY[rows - 1] + rowH[rows - 1] + TOP + 20;
  const out = [`<defs><marker id="ah-${d.id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="f-arrowhead"/></marker></defs>`,
    `<rect width="${W}" height="${H}" class="f-bg"/>`];
  for (const e of d.edges ?? []) {
    const a = pos(d.nodes.find((n) => n.id === e.from)); const b = pos(d.nodes.find((n) => n.id === e.to));
    const m = e.line ? '' : ` marker-end="url(#ah-${d.id})"${e.both ? ` marker-start="url(#ah-${d.id})"` : ''}`;
    let x1, y1, x2, y2, lx, ly, anchor;
    if (a.x === b.x) { // vertical, next row
      const down = b.y > a.y; x1 = x2 = a.x + 170;
      y1 = down ? a.y + a.h + 4 : a.y - 4; y2 = down ? b.y - 6 : b.y + b.h + 6;
      lx = x1 + 12; ly = (y1 + y2) / 2 + 4;
    } else { // horizontal, same row
      const right = b.x > a.x; y1 = y2 = a.y + 40;
      x1 = right ? a.x + a.w + 4 : a.x - 4; x2 = right ? b.x - 6 : b.x + b.w + 6;
      lx = (x1 + x2) / 2; ly = y1 - 10; anchor = 'middle';
    }
    out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${e.line ? 'f-link' : 'f-edge'}" data-edge="${esc(e.from)}-${esc(e.to)}"${m}/>`);
    if (e.label) out.push(text(lx, ly, e.label, 'f-label', anchor));
  }
  for (const n of d.nodes) {
    const { x, y, w, h: hh } = pos(n);
    const g = [`<g class="f-node${n.accent ? ' f-accent' : ''}" data-node="${esc(n.id)}">`];
    if (n.stack) for (const k of [2, 1]) g.push(`<rect x="${x + k * 8}" y="${y + k * 8}" width="${w}" height="${hh}" class="f-box f-shadow"/>`);
    g.push(`<rect x="${x}" y="${y}" width="${w}" height="${hh}" class="f-box${n.dashed ? ' f-dashed' : ''}"/>`);
    g.push(text(x + 18, y + 28, n.kicker, 'f-kicker'));
    if (n.title) g.push(text(x + 18, y + 52, n.title, 'f-title'));
    (n.lines ?? []).forEach((l, i) => g.push(text(x + 18, y + (n.title ? 72 : 50) + 18 * i, l, 'f-line')));
    g.push('</g>');
    out.push(g.join(''));
  }
  return { svg: out.join('\n'), width: W, height: H };
}

function chartSvg(c, lang) {
  const labelW = Math.max(...c.bars.map((b) => b.label.length)) * CH + 40;
  const X0 = 30, x0 = X0 + labelW, w = 430, BAR = c.bars.length > 4 ? 24 : 32, STEP = c.bars.length > 4 ? 40 : 66;
  const out = []; let y = 34;
  out.push(text(X0, y, c.title, 'f-kicker'));
  if (c.subtitle) { y += 22; out.push(text(X0, y, c.subtitle, 'f-line')); }
  if (c.header) { y += 30; out.push(text(X0, y, c.header, 'f-label')); }
  y += 20;
  c.bars.forEach((b, i) => {
    const by = y + i * STEP; const len = Math.max(2, (b.value / c.max) * w);
    out.push(`<g class="f-row${b.accent ? ' f-accent' : ''}" data-bar="${i}">`
      + text(X0, by + BAR / 2 + 5, b.label, 'f-title')
      + `<rect x="${x0}" y="${by}" width="${len.toFixed(1)}" height="${BAR}" class="f-bar"/>`
      + text(x0 + len + 12, by + (b.note ? BAR / 2 - 1 : BAR / 2 + 5), b.display, 'f-value')
      + (b.note ? text(x0 + len + 12, by + BAR / 2 + 15, b.note, 'f-label') : '')
      + '</g>');
  });
  y += c.bars.length * STEP + 4;
  out.push(`<line x1="${x0}" y1="${y}" x2="${x0 + w}" y2="${y}" class="f-axis"/>`);
  if (c.ticks?.length) {
    for (const t of c.ticks) {
      const x = x0 + (t / c.max) * w;
      out.push(`<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 6}" class="f-axis"/>`, text(x, y + 22, t.toLocaleString(lang === 'nl' ? 'nl-NL' : 'en'), 'f-label', 'middle'));
    }
    y += 22;
  }
  if (c.unit) { y += 18; out.push(text(x0 + w, y, c.unit, 'f-label', 'end')); }
  if (c.footnote) { y += 26; out.push(text(X0, y, c.footnote, 'f-line')); }
  const W = Math.max(x0 + w + 200, X0 + cw((c.subtitle ?? '').length) + 30, X0 + cw((c.footnote ?? '').length) + 30);
  const H = y + 24;
  return { svg: `<rect width="${W}" height="${H}" class="f-bg"/>\n${out.join('\n')}`, width: Math.ceil(W), height: Math.ceil(H) };
}

/** A one-sentence text summary for screen readers and the corpus. */
export function summary(kind, spec) {
  if (kind === 'chart') return `${spec.title}: ${spec.bars.map((b) => `${b.label} ${b.display}${b.note ? ` (${b.note})` : ''}`).join('; ')}.`;
  return `${spec.title}: ${spec.nodes.map((n) => `${n.kicker.toLowerCase()} (${n.title ?? (n.lines ?? []).join(' ')})`).join(', ')}.`;
}

/** Rows for the data table under the figure: [header, ...rows]. */
export function dataRows(kind, spec) {
  if (kind === 'chart') return [[spec.header ?? '', spec.unit ?? '', ''], ...spec.bars.map((b) => [b.label, b.display, b.note ?? ''])];
  return [['', '', ''], ...spec.nodes.map((n) => [n.kicker, n.title ?? '', (n.lines ?? []).join(' ')]),
    ...(spec.edges ?? []).filter((e) => e.label).map((e) => [`${e.from} ${e.both ? '⇄' : '→'} ${e.to}`, e.label, ''])];
}

/**
 * The whole figure as HTML: the SVG (role img, title + summary), a caption with the source link,
 * notes, and the data as a table in <details> (read without JavaScript, in 80x25 and by screen readers).
 * @param {{ dataLabel: string, sourceLabel: string, lang?: string, sourceUrl?: string }} t  interface words; sourceUrl overrides href
 */
export function figureHtml(kind, spec, t) {
  const { svg, width, height } = renderSvg(kind, spec, t.lang);
  const tid = `fig-${spec.id}-t`; const did = `fig-${spec.id}-d`;
  const rows = dataRows(kind, spec);
  const head = rows[0].some(Boolean) ? `<thead><tr>${rows[0].map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>` : '';
  const body = rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
  const href = t.sourceUrl ?? spec.source.href;
  return `<figure class="stage-fig fig-${kind}" id="fig-${spec.id}" data-figure="${kind}:${spec.id}">`
    + `<svg viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${tid} ${did}" xmlns="http://www.w3.org/2000/svg">`
    + `<title id="${tid}">${esc(spec.title)}</title><desc id="${did}">${esc(summary(kind, spec))}</desc>${svg}</svg>`
    + `<figcaption>${esc(spec.caption)} ${esc(t.sourceLabel)}: <a href="${esc(href)}"${/^https:/.test(href) ? ' rel="noopener"' : ''}>${esc(spec.source.label)}</a>.</figcaption>`
    + (spec.notes?.length ? `<ul class="fig-notes">${spec.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '')
    + `<details class="fig-data"><summary>${esc(t.dataLabel)}</summary><div class="table-wrap"><table class="table">${head}<tbody>${body}</tbody></table></div></details>`
    + `</figure>\n`;
}
