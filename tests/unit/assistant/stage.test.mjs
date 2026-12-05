// The stage cues (ADR 0010): the model directs, it does not create. Cue lines never reach the visitor,
// only offered items pass, positions are in the text the visitor gets, and a default scene is chosen
// by the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite } from '../../../site/build.mjs';
import { stageIndex, offerItems, defaultScene, parseCue, createCueFilter, stagePrompt, describeItems, MAX_CUES } from '../../../assistant/src/stage.mjs';

const diagram = { id: 'diagram:flow-architecture', kind: 'diagram', doc: 'products/flow/architecture.md', title: 'Flow',
  spec: { nodes: [{ id: 'clients', title: 'Clients' }, { id: 'kafka', title: 'Kafka' }] } };
const chart = { id: 'chart:flow-sustained', kind: 'chart', doc: 'products/flow/benchmarks.md', title: 'Sustained',
  spec: { bars: [{ label: '1 node', display: '~850' }, { label: '2 nodes', display: '~1,700' }] } };
const product = { id: 'product:flow', kind: 'product', doc: 'products/flow/README.md', title: 'TaktX Flow' };
const quote = { id: 'quote:principles-1', kind: 'quote', doc: 'principles.md', text: 'The requirements justify the architecture.' };
const stage = stageIndex({ items: [product, diagram, chart, quote] });

test('offered items: the named product with its own figures first, then the sources; nothing else', () => {
  const o = offerItems(stage, { pins: ['products/flow/README.md'], sources: [{ path: 'products/flow/benchmarks.md' }] });
  assert.deepEqual(o.map((i) => i.id), ['product:flow', 'diagram:flow-architecture', 'chart:flow-sustained'], 'its own figures even when not retrieved');
  assert.deepEqual(offerItems(stage, { sources: [{ path: 'contact.md' }] }), []);
  assert.equal(stageIndex(null).size, 0, 'no catalogue: the stage is off');
});

test('default scene: the named product or the best source, never a quote or a passing match', () => {
  const src = (...p) => p.map((path) => ({ path }));
  assert.deepEqual(defaultScene([quote, chart], [], src('products/flow/benchmarks.md')), ['chart:flow-sustained']);
  assert.deepEqual(defaultScene([chart, product], ['products/flow/README.md'], src('products/flow/benchmarks.md')), ['product:flow']);
  assert.deepEqual(defaultScene([quote], [], src('principles.md')), []);
  assert.deepEqual(defaultScene([chart], [], src('help.md', 'products/flow/benchmarks.md')), [], 'not from a lower source');
});

test('a product or client is offered only when named or the best source', () => {
  const o = offerItems(stage, { sources: [{ path: 'help.md' }, { path: 'privacy.md' }, { path: 'products/flow/README.md' }, { path: 'products/flow/architecture.md' }] });
  assert.deepEqual(o.map((i) => i.id), ['diagram:flow-architecture'], 'figures yes, the product no');
});

test('a cue is valid only for an offered item and a real part', () => {
  const offered = [product, diagram, chart];
  assert.deepEqual(parseCue(' show product:flow', offered), { op: 'show', id: 'product:flow' });
  assert.deepEqual(parseCue('focus diagram:flow-architecture kafka', offered), { op: 'focus', id: 'diagram:flow-architecture', part: 'kafka' });
  assert.deepEqual(parseCue('focus chart:flow-sustained 2.', offered), { op: 'focus', id: 'chart:flow-sustained', part: '2' });
  assert.deepEqual(parseCue('clear', offered), { op: 'clear' });
  assert.deepEqual(parseCue('focus diagram:flow-architecture kafka (the only interface)', offered), { op: 'focus', id: 'diagram:flow-architecture', part: 'kafka' }, 'copied descriptions are ignored');
  assert.deepEqual(parseCue('focus product:flow (the product)', offered), { op: 'focus', id: 'product:flow' });
  assert.deepEqual(parseCue('show **product:flow**', offered), { op: 'show', id: 'product:flow' });
  for (const bad of ['show quote:principles-1', 'show product:babbl', 'focus chart:flow-sustained 3', 'focus product:flow diagram',
    'draw chart:flow-sustained', 'focus diagram:flow-architecture database', 'show <img src=x>', '']) {
    assert.equal(parseCue(bad, offered), null, bad);
  }
});

function run(chunks, offered = [product, diagram, chart]) {
  let text = ''; const cues = [];
  const f = createCueFilter({ offered, emit: (t) => { text += t; }, cue: (c) => cues.push(c) });
  for (const c of chunks) f.feed(c);
  f.end();
  return { text, cues };
}

test('cue lines are taken out of the text, wherever the stream splits them', () => {
  const answer = 'Flow runs on Kafka [1].\nSTAGE: show diagram:flow-architecture\nClients talk only to Kafka.\nSTAGE: focus diagram:flow-architecture kafka\nThat is all.';
  const whole = run([answer]);
  assert.equal(whole.text, 'Flow runs on Kafka [1].\nClients talk only to Kafka.\nThat is all.');
  assert.deepEqual(whole.cues, [
    { op: 'show', id: 'diagram:flow-architecture', at: 24 },
    { op: 'focus', id: 'diagram:flow-architecture', part: 'kafka', at: 52 },
  ]);
  assert.equal(whole.text.slice(whole.cues[1].at), 'That is all.', 'the position is in the text the visitor gets');
  for (const size of [1, 2, 3, 5, 7]) {
    const chunks = []; for (let i = 0; i < answer.length; i += size) chunks.push(answer.slice(i, i + size));
    assert.deepEqual(run(chunks), whole, `chunks of ${size}`);
  }
});

test('invalid cues vanish from the text too; a cue at the very end works; limits hold', () => {
  const r = run(['STAGE: show product:babbl\nText. STAGE: draw it\nMore.\nSTAGE: show product:flow']);
  assert.equal(r.text, 'Text.\nMore.\n');
  assert.deepEqual(r.cues, [{ op: 'show', id: 'product:flow', at: 12 }]);
  assert.deepEqual(run(['STAGE: show product:flow\nSTAGE: show product:flow\nx']).cues.length, 1, 'no double show');
  const many = Array.from({ length: 20 }, (_, i) => `STAGE: focus chart:flow-sustained ${1 + (i % 2)}\n`).join('');
  assert.equal(run([many]).cues.length, MAX_CUES);
  assert.equal(run(['STAG', 'E is a word; STAGED too.']).text, 'STAGE is a word; STAGED too.', 'only the marker with a colon counts');
});

test('the prompt lists only the offered ids and parts, and the current scene', () => {
  const p = stagePrompt({ offered: [product, chart, quote], scene: ['product:flow'] });
  assert.match(p, /It now shows: product:flow/);
  assert.match(p, /chart:flow-sustained — chart: Sustained — parts: 1 \(1 node: ~850\), 2 \(2 nodes: ~1,700\)/);
  assert.match(describeItems([quote]), /Eric's view: "The requirements justify/);
  assert.equal(stagePrompt({ offered: [], scene: [] }), '');
});

test('the real catalogue: Flow questions get the figures offered', async () => {
  const out = mkdtempSync(join(tmpdir(), 'taktx-stage-'));
  await buildSite({ outDir: out, log: () => {} });
  const cat = JSON.parse(readFileSync(join(out, 'assets', 'stage.en.json'), 'utf8'));
  const s = stageIndex(cat);
  const o = offerItems(s, { pins: ['products/flow/README.md'], sources: [{ path: 'products/flow/benchmarks.md' }, { path: 'products/flow/architecture.md' }] });
  assert.deepEqual(defaultScene(o, ['products/flow/README.md']), ['product:flow']);
  assert.ok(o.some((i) => i.id === 'chart:flow-raw') && o.some((i) => i.id === 'diagram:flow-architecture'));
  assert.ok(parseCue('focus diagram:flow-architecture kafka', o));
});

test('a follow-up on the same topic keeps the stage; a new product starts anew', async () => {
  const { carriedScene } = await import('../../../assistant/src/stage.mjs');
  const offered = [product, diagram, chart];
  const pins = ['products/flow/README.md'];
  assert.deepEqual(carriedScene(['product:flow', 'chart:flow-sustained'], offered, pins), ['product:flow', 'chart:flow-sustained']);
  assert.deepEqual(carriedScene(['product:babbl'], offered, pins), [], 'not offered: a different subject');
  assert.deepEqual(carriedScene(['chart:flow-sustained'], offered, ['portfolio/rabobank.md']), [], 'a newly named client starts anew');
  assert.deepEqual(carriedScene(['chart:flow-sustained'], offered, []), ['chart:flow-sustained'], 'no named subject: keep what still fits');
  assert.deepEqual(carriedScene('product:flow', offered, pins), []);
  assert.deepEqual(carriedScene([{}, 'product:flow', 'a', 'b', 'c'], offered, pins), ['product:flow'], 'at most three, strings only');
  assert.match(stagePrompt({ offered, scene: ['product:flow'], carried: true }), /follow-up[^]*build on it/);
});

test('with a named subject, figures only from its own pages', () => {
  const babblFirst = offerItems(stage, { pins: ['products/babbl/README.md'], sources: [{ path: 'products/babbl/README.md' }, { path: 'products/flow/architecture.md' }] });
  assert.ok(!babblFirst.some((i) => i.kind === 'diagram'), 'no Flow diagram for a Babbl question');
  const flow = offerItems(stage, { pins: ['products/flow/README.md'], sources: [{ path: 'products/flow/architecture.md' }, { path: 'principles.md' }] });
  assert.deepEqual(flow.map((i) => i.id), ['product:flow', 'diagram:flow-architecture', 'chart:flow-sustained', 'quote:principles-1']);
});
