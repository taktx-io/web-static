// Named things first (stage plan, phase 0): a product, client or Eric's view named in the question puts
// its own page first, whatever general words match elsewhere; short names only as written.
import test from 'node:test';
import assert from 'node:assert/strict';
import { passages, createIndex } from '../../../assistant/src/retrieve.mjs';
import { createEntities, selectSources } from '../../../assistant/src/entities.mjs';

const DOCS = [
  { path: 'products/babbl/README.md', label: 'Babbl', aliases: ['Babbl'], text: '# Babbl\nA voice companion for older people. Speech and conversational AI, privacy.\n' + 'Families can help. '.repeat(40) + '\nStatus: prototype.' },
  { path: 'expertise/ai.md', label: 'AI architecture', text: '# AI architecture\nTechnical AI architecture, privacy, speech, technically sound AI strategy. AI AI AI technical.' },
  { path: 'portfolio/ns.md', label: 'Nederlandse Spoorwegen', aliases: ['Nederlandse Spoorwegen', 'NS'], text: '# NS\nJava at the railways.' },
  { path: 'portfolio/kvk.md', label: 'Kamer van Koophandel', aliases: ['KvK'], text: '# KvK\nJava at the chamber.' },
  { path: 'help.md', label: 'Help', text: '# Help\nExample: how does Babbl work technically? ask anything.' },
].map((d) => ({ ...d, url: '/', title: d.label }));
const docs = new Map(DOCS.map((d) => [d.path, d]));
const e = createEntities(docs);
const index = createIndex(passages(DOCS, 200));

test('names are found as whole words, in the order named; short names only as written', () => {
  assert.deepEqual(e.find('What did Eric do at NS and the KvK?'), ['portfolio/ns.md', 'portfolio/kvk.md']);
  assert.deepEqual(e.find('vertel over BABBL'), ['products/babbl/README.md']);
  assert.deepEqual(e.find('Babbls verhaal, babbling on'), []);
  assert.deepEqual(e.find('wat ns ik, kvk?'), []);
  assert.deepEqual(e.find('de Nederlandse   Spoorwegen'), ['portfolio/ns.md']);
  assert.equal(e.has('portfolio/ns.md'), true); assert.equal(e.has('help.md'), false);
});

test('a named product outranks pages that only share general words; help never wins on its examples', () => {
  const q = 'How does Babbl work technically? AI privacy';
  const plain = index.search(q, { limit: 3, weights: { 'help.md': 0.05 } }).map((h) => h.item.path);
  assert.notEqual(plain[0], 'products/babbl/README.md'); // the problem this solves
  const got = selectSources(index, q, { pins: e.find(q), limit: 5, weights: { 'help.md': 0.05 } }).map((it) => it.path);
  assert.equal(got[0], 'products/babbl/README.md');
  assert.ok(got.filter((p) => p === 'products/babbl/README.md').length >= 2);
  assert.ok(!got.slice(0, 3).includes('help.md'));
  // a follow-up without a name: the pinned topic still comes first, even with no matching words
  assert.equal(selectSources(index, 'and then?', { pins: ['products/babbl/README.md'], limit: 3 })[0].path, 'products/babbl/README.md');
});

test('a named product: its other pages count more than a page elsewhere with the same words', async () => {
  const { selectSources } = await import('../../../assistant/src/entities.mjs');
  const { createIndex } = await import('../../../assistant/src/retrieve.mjs');
  const items = [
    { id: 1, path: 'products/flow/README.md', title: 'Flow', text: 'Flow is a BPMN engine.' },
    { id: 2, path: 'portfolio/taktx.md', title: 'TaktX', text: 'Technisch opgebouwd: architectuur, bouw en technische keuzes voor Flow.' },
    { id: 3, path: 'products/flow/architecture.md', title: 'Architectuur', text: 'Flow is technisch opgebouwd op Kafka.' },
  ];
  const out = selectSources(createIndex(items), 'Hoe is Flow technisch opgebouwd?', { pins: ['products/flow/README.md'], limit: 2 });
  assert.deepEqual(out.map((it) => it.path), ['products/flow/README.md', 'products/flow/architecture.md']);
});
