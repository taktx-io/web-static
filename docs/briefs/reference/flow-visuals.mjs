// Run: node docs/briefs/reference/flow-visuals.mjs docs/briefs/stage-flow-visuals-draft.html
// Draft generator: Flow architecture diagram + benchmark charts as phosphor-style inline SVG.
// Numbers are copied from the public Flow docs (src/assets/docs/content/{8,9,10}.json); nothing computed
// except bar lengths.
import { writeFileSync } from 'node:fs';

const C = { void: '#080E0B', screen: '#0B150E', panel: '#0D1711', phos: '#79FFAA', text: '#B9F5C9', read: '#A2D5B0', meta: '#7FA98E', rule: '#30483A', frame: '#568866' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const t = (x, y, s, { size = 14, fill = C.read, weight = 400, anchor = 'start' } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}">${esc(s)}</text>`;
const box = (x, y, w, h, { stroke = C.frame, fill = C.panel, dash = '' } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const arrow = (x1, y1, x2, y2, both = false) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.phos}" stroke-width="1.5" marker-end="url(#ah)"${both ? ' marker-start="url(#ah)"' : ''}/>`;

// ---------- 1. architecture ----------
function architecture() {
  const W = 880, H = 520;
  const out = [];
  out.push(`<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${C.phos}"/></marker></defs>`);
  // clients
  out.push(box(40, 30, 340, 96));
  out.push(t(60, 60, 'CLIENTS', { size: 13, fill: C.meta, weight: 600 }));
  out.push(t(60, 86, 'applications and services', { size: 15, fill: C.text }));
  out.push(t(60, 108, 'job workers · user tasks', { size: 14 }));
  // arrow clients <-> kafka
  out.push(arrow(210, 130, 210, 190, true));
  out.push(t(222, 166, 'commands in, events out', { size: 13, fill: C.meta }));
  // kafka
  out.push(box(40, 196, 340, 150, { stroke: C.phos }));
  out.push(t(60, 226, 'KAFKA CLUSTER', { size: 13, fill: C.phos, weight: 600 }));
  out.push(t(60, 252, 'the only interface', { size: 15, fill: C.text }));
  out.push(t(60, 278, '· topics per job worker, user task', { size: 13 }));
  out.push(t(60, 296, '  and process type, created on demand', { size: 13 }));
  out.push(t(60, 316, '· changelog topics for all state', { size: 13 }));
  out.push(t(60, 334, '· plugins also talk via topics', { size: 13 }));
  // arrow kafka <-> engine
  out.push(arrow(210, 350, 210, 404, true));
  out.push(t(222, 388, 'partitioned by process instance', { size: 13, fill: C.meta }));
  // engine nodes (stacked)
  for (let i = 2; i >= 0; i--) out.push(box(40 + i * 10, 410 + i * 10, 340, 80, { stroke: i ? C.rule : C.frame }));
  out.push(t(60, 440, 'ENGINE NODES', { size: 13, fill: C.meta, weight: 600 }));
  out.push(t(60, 464, 'stateless Kafka Streams workers', { size: 15, fill: C.text }));
  out.push(t(60, 482, 'each owns a subset of partitions', { size: 13 }));
  // state store
  out.push(box(430, 410, 310, 80, { dash: '4 3' }));
  out.push(t(446, 438, 'STATE STORES', { size: 13, fill: C.meta, weight: 600 }));
  out.push(t(446, 460, 'instances, variables, timers,', { size: 12 }));
  out.push(t(446, 477, 'subscriptions; restored from changelog', { size: 12 }));
  out.push(`<line x1="380" y1="450" x2="428" y2="450" stroke="${C.frame}" stroke-width="1.5"/>`);
  // stream consumers
  out.push(arrow(384, 232, 576, 232));
  out.push(t(396, 220, 'CQRS event stream', { size: 13, fill: C.meta }));
  for (let i = 2; i >= 0; i--) out.push(box(580 + i * 10, 176 + i * 10, 270, 96, { stroke: i ? C.rule : C.frame }));
  out.push(t(598, 206, 'STREAM CONSUMERS', { size: 13, fill: C.meta, weight: 600 }));
  out.push(t(598, 232, 'live process state', { size: 15, fill: C.text }));
  out.push(t(598, 254, '100–200 ms at low load', { size: 13 }));
  // scaling note
  out.push(t(440, 324, 'Scale out: add engine nodes and partitions.', { size: 13, fill: C.read }));
  out.push(t(440, 342, 'A failed node’s state is restored from', { size: 13, fill: C.read }));
  out.push(t(440, 360, 'its changelog; other nodes take over.', { size: 13, fill: C.read }));
  return { W, H, body: out.join('\n') };
}

// ---------- 2. sustained throughput (typical model) ----------
function sustained() {
  const W = 880, H = 300;
  const rows = [
    { label: '1 engine node', v: 850, val: '~850 PI/s', note: '>100k concurrent instances' },
    { label: '2 engine nodes', v: 1700, val: '~1,700 PI/s', note: '>200k concurrent instances' },
  ];
  const x0 = 190, max = 2000, w = 520;
  const out = [];
  out.push(t(40, 34, 'SUSTAINED STARTS, "TYPICAL" MODEL', { size: 13, fill: C.meta, weight: 600 }));
  out.push(t(40, 56, '10 service tasks (200 ms each) · 2 timers (1 min) · 1 gateway · 12 partitions', { size: 13 }));
  rows.forEach((r, i) => {
    const y = 92 + i * 70; const len = (r.v / max) * w;
    out.push(t(40, y + 22, r.label, { size: 15, fill: C.text }));
    out.push(`<rect x="${x0}" y="${y}" width="${len}" height="32" fill="${C.phos}" opacity="${i ? 1 : 0.55}"/>`);
    out.push(t(x0 + len + 12, y + 16, r.val, { size: 16, fill: C.phos, weight: 600 }));
    out.push(t(x0 + len + 12, y + 34, r.note, { size: 12, fill: C.meta }));
  });
  // axis
  out.push(`<line x1="${x0}" y1="232" x2="${x0 + w}" y2="232" stroke="${C.rule}"/>`);
  for (const v of [0, 500, 1000, 1500, 2000]) {
    const x = x0 + (v / max) * w;
    out.push(`<line x1="${x}" y1="232" x2="${x}" y2="238" stroke="${C.rule}"/>`);
    out.push(t(x, 254, v.toLocaleString('en'), { size: 12, fill: C.meta, anchor: 'middle' }));
  }
  out.push(t(x0 + w, 272, 'process instances started per second', { size: 12, fill: C.meta, anchor: 'end' }));
  out.push(t(40, 300, 'Latency (2 nodes): p50 ~200–250 ms · p95 ~400–500 ms · p99 ~600–800 ms', { size: 13, fill: C.read }));
  return { W, H: 320, body: out.join('\n') };
}

// ---------- 3. raw throughput (no wait states) ----------
function raw() {
  const rows = [
    ['3', '1', '2', 'yes', 35714], ['3', '1', '4', 'yes', 62500], ['3', '1', '6', 'yes', 62500],
    ['6', '1', '6', 'yes', 66667], ['6', '1', '6', 'yes', 71429], ['12', '2', '6', 'yes', 111111], ['12', '2', '6', 'no', 142857],
  ];
  const W = 880, H = 110 + rows.length * 38 + 40;
  const x0 = 230, max = 150000, w = 460;
  const out = [];
  out.push(t(40, 34, 'RAW THROUGHPUT, TRIVIAL MODEL WITHOUT WAIT STATES', { size: 13, fill: C.meta, weight: 600 }));
  out.push(t(40, 56, '1,000,000 instances as fast as possible · acks=all, idempotence on', { size: 13 }));
  out.push(t(40, 88, 'partitions · nodes · threads · broadcast', { size: 12, fill: C.meta }));
  rows.forEach(([p, n, th, b, v], i) => {
    const y = 102 + i * 38; const len = (v / max) * w;
    out.push(t(40, y + 18, `${p.padStart(2)} · ${n} · ${th} · ${b === 'yes' ? 'on ' : 'off'}`, { size: 14, fill: C.text }));
    out.push(`<rect x="${x0}" y="${y + 2}" width="${len}" height="22" fill="${C.phos}" opacity="${n === '2' ? 1 : 0.55}"/>`);
    out.push(t(x0 + len + 10, y + 19, `${v.toLocaleString('en')} PI/s`, { size: 14, fill: C.phos, weight: 600 }));
  });
  const ya = 102 + rows.length * 38 + 8;
  out.push(`<line x1="${x0}" y1="${ya}" x2="${x0 + w}" y2="${ya}" stroke="${C.rule}"/>`);
  out.push(t(40, ya + 26, 'Broadcast off = no exports of state updates (headless). The best single-node run used 4 starter threads.', { size: 12, fill: C.meta }));
  return { W, H: ya + 40, body: out.join('\n') };
}

const svg = ({ W, H, body }, title, desc) => `<svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t-${title.replace(/\W/g, '')}" xmlns="http://www.w3.org/2000/svg" font-family="'IBM Plex Mono', monospace">
<title id="t-${title.replace(/\W/g, '')}">${esc(title)}</title><desc>${esc(desc)}</desc>
<rect width="${W}" height="${H}" fill="${C.screen}"/>
${body}
</svg>`;

const SRC = 'https://taktx.io/flow/documentation/taktx-performance-benchmark';
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Flow visuals draft</title>
<style>
@font-face { font-family: "IBM Plex Mono"; font-weight: 400; src: url(../../site/assets/fonts/ibm-plex-mono-latin-400-normal.woff2) format("woff2"); }
@font-face { font-family: "IBM Plex Mono"; font-weight: 600; src: url(../../site/assets/fonts/ibm-plex-mono-latin-600-normal.woff2) format("woff2"); }
body { margin: 0; background: ${C.void}; color: ${C.read}; font: 15px/1.6 "IBM Plex Mono", monospace; }
main { max-width: 920px; margin: 0 auto; padding: 32px 16px 64px; }
h1 { color: ${C.text}; font-size: 22px; margin: 0 0 6px; } h2 { color: ${C.phos}; font-size: 16px; margin: 40px 0 10px; }
.note { color: ${C.meta}; font-size: 13px; } figure { margin: 0; border: 1px solid ${C.rule}; } svg { display: block; width: 100%; height: auto; }
figcaption { padding: 10px 14px; border-top: 1px solid ${C.rule}; font-size: 13px; color: ${C.meta}; } a { color: ${C.phos}; }
</style></head><body><main>
<h1>TaktX Flow — diagram and charts (DRAFT for Eric)</h1>
<p class="note">Stage plan, phase 0. Only measured numbers from the public Flow documentation; no comparisons with other engines. Data sheet and open questions: stage-flow-visuals-draft.md. Generated by reference/flow-visuals.mjs.</p>
<h2>1. How Flow is built</h2>
<figure>${svg(architecture(), 'TaktX Flow architecture', 'Clients talk only to Kafka. Stateless engine nodes, Kafka Streams workers, own a subset of partitions and keep state in state stores restored from changelog topics. A CQRS event stream topic feeds stream consumers.')}
<figcaption>Source: Flow documentation, “TaktX Engine architecture” (/flow/documentation/taktx-engine-architecture), redrawn.</figcaption></figure>
<h2>2. Sustained throughput</h2>
<figure>${svg(sustained(), 'Sustained throughput, typical BPMN model', 'One engine node about 850 process instances per second with over 100 thousand concurrent instances; two nodes about 1,700 per second with over 200 thousand.')}
<figcaption>Published Oct 2025: engine nodes 4 vCPU each; Kafka 3×2 vCPU (DigitalOcean managed). Source: <a href="${SRC}/sustained-throughput">benchmark, sustained throughput</a>.</figcaption></figure>
<h2>3. Raw throughput (upper bound)</h2>
<figure>${svg(raw(), 'Raw throughput without wait states', 'From 35,714 process instances per second on one node with 3 partitions to 142,857 on two nodes with 12 partitions and broadcast off.')}
<figcaption>Published Oct 2025, same Kafka cluster; one starter node. Source: <a href="${SRC}/raw-throughput">benchmark, raw throughput</a>.</figcaption></figure>
</main></body></html>
`;
writeFileSync(process.argv[2], html);
