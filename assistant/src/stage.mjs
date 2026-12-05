// The stage (stage plan, phase 2; ADR 0010): the model directs, it does not create. Everything the
// stage can show is an item of the catalogue the site build publishes (assets/stage.<lang>.json). The
// model may only write short cue lines that name an item by id:
//
//   STAGE: show <id>            put the item on the stage
//   STAGE: focus <id> [<part>]  highlight the item, or one node of a diagram / one bar of a chart
//   STAGE: remove <id>          take it off
//   STAGE: clear                empty the stage
//
// The server takes every cue line out of the answer text, checks it against the items offered for
// this question, and sends a `cue` event with the text position it belongs to (`at`: the number of
// answer characters before it). Invalid cues are dropped. The visitor never sees a cue line, and the
// signed history keeps only the text. Before the model writes anything, `meta.scene` holds a default
// scene chosen by the server, so a stage is never empty because the model forgot to direct.

export const OPS = ['show', 'focus', 'remove', 'clear'];
export const MAX_CUES = 8;
export const MAX_OFFERED = 8;
const FIGURE_SOURCES = 4;
export const MARK = 'STAGE:';

/** The catalogue as a Map id → item (an empty map without the file: the stage is then simply off). */
export function stageIndex(catalogue) {
  return new Map((catalogue?.items ?? []).map((i) => [i.id, i]));
}

/** The parts of an item that `focus` may name: diagram nodes by id, chart bars by number (1…n). */
export function partsOf(item) {
  if (item.kind === 'diagram') return item.spec.nodes.map((n) => n.id);
  if (item.kind === 'chart') return item.spec.bars.map((_, i) => String(i + 1));
  return [];
}

/**
 * The items offered for one question. A product or client experience only when its document is named
 * (or the topic) or is the best source: a passing match in the fourth source is not what the question
 * is about. Figures and quotes from the best few sources too.
 * @param {Map<string, object>} stage
 * @param {{pins: string[], sources: Array<{path}>}} o
 */
export function offerItems(stage, { pins = [], sources = [] }) {
  const main = new Set([...pins, ...sources.slice(0, 1).map((s) => s.path)]);
  const docs = [...new Set([...pins, ...sources.slice(0, FIGURE_SOURCES).map((s) => s.path)])];
  const fits = (i) => main.has(i.doc) || i.kind === 'diagram' || i.kind === 'chart' || i.kind === 'quote';
  const out = [];
  for (const doc of docs) for (const item of stage.values()) if (item.doc === doc && fits(item) && out.length < MAX_OFFERED) out.push(item);
  return out;
}

/**
 * The default scene: the first product, experience or figure of a named document (or the topic), else
 * of the best source. Quotes are never a default: a view is shown only when the model discusses it.
 */
export function defaultScene(offered, pins = [], sources = []) {
  const main = pins.length ? pins : sources.slice(0, 1).map((s) => s.path);
  const first = offered.find((i) => main.includes(i.doc) && i.kind !== 'quote');
  return first ? [first.id] : [];
}

/** One line per offered item for the prompt: id, what it is, and the parts focus may name. */
export function describeItems(offered) {
  return offered.map((i) => {
    const what = i.kind === 'quote' ? `Eric's view: "${i.text}"` : `${i.kind}: ${i.title}`;
    const parts = i.kind === 'diagram' ? ` — parts: ${i.spec.nodes.map((n) => `${n.id} (${n.title ?? n.kicker})`).join(', ')}`
      : i.kind === 'chart' ? ` — parts: ${i.spec.bars.map((b, n) => `${n + 1} (${b.label.trim()}: ${b.display})`).join(', ')}` : '';
    return `${i.id} — ${what}${parts}`;
  }).join('\n');
}

/**
 * Check one cue line (without the marker) against the offered items.
 * @returns {{op, id?, part?} | null}
 */
export function parseCue(line, offered) {
  // Words after a valid cue (a model copying "(the only interface)" from the list) are ignored: only
  // the checked op, id and part are ever used.
  const [op, id, part] = String(line).trim().replace(/[*`]/g, '').split(/\s+/).map((w) => w.replace(/[.,;:]+$/, ''));
  if (!OPS.includes(op)) return null;
  if (op === 'clear') return { op };
  const item = offered.find((i) => i.id === id);
  if (!item) return null;
  if (op === 'focus' && partsOf(item).includes(part)) return { op, id, part };
  if (op === 'focus' && part !== undefined && !part.startsWith('(')) return null;
  return { op, id };
}

/**
 * Takes cue lines out of the streaming answer. `emit(text)` gets the answer without them; `cue(c)`
 * gets each valid cue with `at`, its position in that text. A cue may start anywhere in a line and
 * runs to the end of the line; text that could be the start of the marker is held back until it
 * is clear.
 */
export function createCueFilter({ offered, emit, cue }) {
  let buf = ''; let at = 0; let count = 0; const shown = new Set();
  const out = (t) => { if (at === 0) t = t.replace(/^\s+/, ''); if (t) { at += t.length; emit(t); } };
  const take = (line) => {
    const c = parseCue(line, offered);
    if (!c || count >= MAX_CUES) return;
    if (c.op === 'show' && shown.has(c.id)) return;
    if (c.op === 'show') shown.add(c.id);
    if (c.op === 'clear') shown.clear();
    count++; cue({ ...c, at });
  };
  function drain(final) {
    for (;;) {
      const i = buf.indexOf(MARK);
      if (i >= 0) {
        out(buf.slice(0, i).replace(/[ \t]+$/, ''));
        const nl = buf.indexOf('\n', i);
        if (nl < 0) { buf = buf.slice(i); if (final) { take(buf.slice(MARK.length)); buf = ''; } return; }
        take(buf.slice(i + MARK.length, nl));
        // a cue on a line of its own leaves no empty line behind
        const lineStart = i === 0 || buf[i - 1] === '\n';
        buf = buf.slice(lineStart ? nl + 1 : nl);
        continue;
      }
      if (final) { out(buf); buf = ''; return; }
      let keep = 0;
      for (let n = Math.min(MARK.length - 1, buf.length); n > 0; n--) if (MARK.startsWith(buf.slice(-n))) { keep = n; break; }
      out(buf.slice(0, buf.length - keep)); buf = buf.slice(buf.length - keep);
      return;
    }
  }
  return {
    feed(t) { buf += t; drain(false); },
    end() { drain(true); },
    get count() { return count; },
  };
}

/** The prompt section for the stage, or '' when nothing is offered. */
export function stagePrompt({ offered, scene }) {
  if (!offered.length) return '';
  return `
The stage: beside your answer the site shows a stage, and you direct it. It can only show the items listed here; you never describe an item that is not listed and never make up figures, diagrams or quotes.
It now shows: ${scene.length ? scene.join(', ') : 'nothing'}.
Items (id — what it is — parts you may focus):
${describeItems(offered)}
To direct the stage, write a cue: a line of its own that starts with STAGE:, placed directly BEFORE the sentence it belongs to (never at the end of the answer). The visitor never sees cue lines; never mention them. The forms are:
STAGE: show <id>
STAGE: focus <id> <part>
STAGE: remove <id>
STAGE: clear
A part is one of the parts listed for that item, nothing else; products, experience and quotes have no parts.
How to direct:
- When a listed diagram or chart fits your answer, show it before your first sentence about it.
- Each time you then talk about one specific part (a component of a diagram, one bar of a chart), put a focus cue for that part before that sentence. Shape of an answer:
STAGE: show <diagram id>
<sentence about the whole>
STAGE: focus <diagram id> <part>
<sentence about that part>
STAGE: focus <diagram id> <other part>
<sentence about the other part>
- When you give Eric's view and one of the listed quotes says it, show that quote before that sentence.
- Use two to five cues when items fit; none when nothing fits.
`;
}
