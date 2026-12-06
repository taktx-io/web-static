// Level 2 voice: answers spoken while they stream (assistant/src/voice/pipeline.mjs), the streaming
// TTS clients, and the /ask endpoint with `speak: true`. Fake providers only; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { splitSentences, createSpeechPipeline } from '../../../assistant/src/voice/pipeline.mjs';
import { createMistralTts, f32ToS16 } from '../../../assistant/src/voice/mistral.mjs';
import { createPiper, wavToPcm } from '../../../assistant/src/voice/tts.mjs';
import { passages, createIndex } from '../../../assistant/src/retrieve.mjs';
import { createRateLimiter, createBudget } from '../../../assistant/src/limits.mjs';
import { createApp } from '../../../assistant/src/app.mjs';
import { loadConfig } from '../../../assistant/src/config.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('sentences: cut at sentence ends with whitespace, short ones merged, rest kept for later', () => {
  const t = 'TaktX Flow is a BPMN engine. It runs on Kafka, without a database. Version 2.5 is ';
  const { sentences, rest } = splitSentences(t);
  assert.deepEqual(sentences.map((s) => t.slice(s.start, s.end)), ['TaktX Flow is a BPMN engine. ', 'It runs on Kafka, without a database. ']);
  assert.equal(t.slice(rest), 'Version 2.5 is ');
  assert.deepEqual(splitSentences('Ja. Dat klopt helemaal, zeker weten. ').sentences.length, 1, 'a two-letter sentence is merged');
  assert.deepEqual(splitSentences('No end yet', 0, { final: true }).sentences, [{ start: 0, end: 10 }]);
  const first = 'TaktX Flow is an open-source BPMN engine on Kafka, so it scales horizontally. More follows here. ';
  const f = splitSentences(first, 0, { first: true });
  assert.deepEqual(f.sentences.map((x) => first.slice(x.start, x.end)),
    ['TaktX Flow is an open-source BPMN engine on Kafka, ', 'so it scales horizontally. '], 'the first piece may end at a comma');
  assert.equal(first.slice(f.rest), 'More follows here. ', 'a short last sentence waits to be merged');
  assert.equal(splitSentences('Short, then a sentence that goes on. ', 0, { first: true }).sentences.length, 1, 'but not a very short one');
  const long = 'word '.repeat(100);
  assert.ok(splitSentences(long).sentences.every((s) => s.end - s.start <= 280));
});

function fakeTts({ delay = () => 5, fail = () => false } = {}) {
  const calls = [];
  return {
    calls, languages: ['nl', 'en'],
    async stream(text, { onPcm, signal }) {
      calls.push(text);
      const n = calls.length;
      await wait(delay(n));
      if (signal?.aborted) throw new Error('aborted');
      if (fail(n)) throw new Error('tts down');
      onPcm(new Int16Array([n, n]), 24000);
      await wait(2);
      onPcm(new Int16Array([n]), 24000);
    },
  };
}

test('pipeline: audio in sentence order even when a later sentence is synthesised first', async () => {
  const events = [];
  const tts = fakeTts({ delay: (n) => (n === 1 ? 40 : 1) });
  const p = createSpeechPipeline({ tts, language: 'en', send: (e, d) => events.push([e, d]) });
  p.push('First sentence is slower to make. Second sentence is ');
  p.push('quick to make. Third without end');
  await p.end();
  const order = events.filter(([e]) => e !== 'audio').map(([e, d]) => `${e}:${d.seq ?? ''}`);
  assert.deepEqual(order, ['say:0', 'audio-end:0', 'say:1', 'audio-end:1', 'say:2', 'audio-end:2', 'speech-done:']);
  const seqOfAudio = events.filter(([e]) => e === 'audio').map(([, d]) => d.seq);
  assert.deepEqual(seqOfAudio, [...seqOfAudio].sort(), 'audio never out of order');
  assert.equal(Buffer.from(events.find(([e]) => e === 'audio')[1].pcm, 'base64').length, 4, '16-bit samples, base64');
  assert.ok(tts.calls.every((c) => !/\[\d\]/.test(c)));
});

test('pipeline: a failed sentence is marked, the rest still speaks; long answers are cut off; cost counted', async () => {
  const events = []; let chars = 0;
  const p = createSpeechPipeline({ tts: fakeTts({ fail: (n) => n === 1 }), language: 'nl', send: (e, d) => events.push([e, d]), maxChars: 80, charge: (c) => { chars += c; } });
  p.push('De eerste zin gaat helaas mis [1]. De tweede zin wordt wel uitgesproken. De derde zin valt buiten het maximum.');
  await p.end();
  assert.deepEqual(events.find(([e, d]) => e === 'audio-end' && d.seq === 0)[1], { seq: 0, failed: true });
  assert.ok(events.some(([e, d]) => e === 'audio' && d.seq === 1));
  assert.deepEqual(events.at(-1), ['speech-done', { truncated: true }]);
  assert.equal(events.filter(([e]) => e === 'say').length, 2);
  assert.ok(chars > 0 && chars < 80);
});

test('mistral streaming speech: SSE speech.audio.delta with float PCM → 16-bit chunks', async () => {
  const f32 = new Float32Array([0, 0.5, -1, 1]);
  const b64 = Buffer.from(f32.buffer).toString('base64');
  const sse = `event: speech.audio.delta\ndata: {"type":"speech.audio.delta","audio_data":"${b64}"}\n\nevent: speech.audio.done\ndata: {"type":"speech.audio.done"}\n\n`;
  let sent = null;
  const tts = createMistralTts({ baseUrl: 'https://api.mistral.ai/v1', apiKey: 'k', model: 'voxtral-mini-tts-3-0', voices: { en: 'gb_oliver_neutral' },
    fetchImpl: async (url, init) => { sent = JSON.parse(init.body); return new Response(sse, { headers: { 'content-type': 'text/event-stream' } }); } });
  const chunks = [];
  await tts.stream('Hello.', { language: 'en', onPcm: (pcm, rate) => chunks.push([...pcm, rate]) });
  assert.deepEqual(sent, { model: 'voxtral-mini-tts-3-0', input: 'Hello.', voice_id: 'gb_oliver_neutral', response_format: 'pcm', stream: true });
  assert.deepEqual(chunks, [[0, 16383, -32768, 32767, 24000]]);
  assert.deepEqual([...f32ToS16(new Float32Array([2, -2]))], [32767, -32768]);
  await assert.rejects(tts.stream('Hallo.', { language: 'nl', onPcm() {} }), { code: 'language' });
});

test('piper speaks a sentence as one chunk through the same interface', async () => {
  const n = 4; const wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0); wav.write('WAVE', 8); wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(22050, 24); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40); wav.writeInt16LE(1234, 44);
  assert.equal(wavToPcm(new Uint8Array(wav)).rate, 22050);
  const p = createPiper({ url: 'x', voices: { nl: 'v' }, fetchImpl: async () => new Response(wav) });
  const got = []; await p.stream('Hallo.', { language: 'nl', onPcm: (pcm, rate) => got.push(pcm[0], pcm.length, rate) });
  assert.deepEqual(got, [1234, 4, 22050]);
});

// ---- the endpoint ----
const DOCS = [{ path: 'products/flow/README.md', url: '/en/products/flow/', title: 'TaktX Flow', text: '# TaktX Flow\nA BPMN engine on Kafka.' }];
const catalogue = { docs: new Map(DOCS.map((d) => [d.path, d])), dirs: new Set(['', 'products/', 'products/flow/']) };
const knowledge = Object.fromEntries(['nl', 'en'].map((l) => [l, { index: createIndex(passages(DOCS)), ...catalogue }]));
const ANSWER = 'TaktX Flow is a BPMN engine that runs on Kafka [1]. It needs no separate database for its state. ';
const provider = { name: 'scripted', mock: false, async stream({ onText }) { for (const w of ANSWER.match(/.{1,7}/gs)) { onText(w); await wait(1); } return { promptTokens: 10, completionTokens: 10 }; } };

async function serve(env = {}, tts = fakeTts()) {
  const config = loadConfig({ SITE_DIR: 'unused', STATE_DIR: mkdtempSync(join(tmpdir(), 'st-')), ...env });
  const app = createApp({ config, knowledge, provider,
    rate: createRateLimiter({ perMinute: 100, perDay: 100, globalPerMinute: 100 }),
    budget: createBudget({ stateDir: config.stateDir, monthlyBudget: 5, priceInputPerM: 0.15, priceOutputPerM: 0.6 }),
    voice: { recogniser: { transcribe: async () => '' }, tts } });
  const server = createServer((req, res) => app(req, res));
  await new Promise((r) => server.listen(0, r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}
async function ask(url, body) {
  const res = await fetch(`${url}/api/assistant/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: 'en', path: 'README.md', ...body }) });
  const events = [];
  for (const block of (await res.text()).split('\n\n')) { const ev = /event: ([\w-]+)/.exec(block)?.[1]; if (ev) events.push([ev, JSON.parse(/data: (.*)/.exec(block)[1])]); }
  return events;
}

test('ask with speak: the answer streams as text and as audio; sentence offsets point into that text', async () => {
  const s = await serve();
  try {
    const ev = await ask(s.url, { question: 'What is TaktX Flow?', speak: true });
    assert.equal(ev[0][1].speech, true);
    const text = ev.filter(([e]) => e === 'delta').map(([, d]) => d.t).join('');
    assert.equal(text, ANSWER);
    const says = ev.filter(([e]) => e === 'say').map(([, d]) => text.slice(d.start, d.end));
    assert.deepEqual(says, ['TaktX Flow is a BPMN engine that runs on Kafka [1]. ', 'It needs no separate database for its state. ']);
    assert.ok(ev.some(([e]) => e === 'audio'));
    const names = ev.map(([e]) => e);
    assert.ok(names.indexOf('done') < names.indexOf('speech-done') && names.at(-1) === 'speech-done');
    const plain = await ask(s.url, { question: 'What is TaktX Flow?' });
    assert.ok(!plain.some(([e]) => e === 'say' || e === 'audio'), 'no audio unless asked');
    assert.equal('speech' in plain[0][1], false);
  } finally { await s.close(); }
});

test('ask with speak: no audio without a voice for the answer language, or with voice off', async () => {
  const nlOnly = await serve({}, { ...fakeTts(), languages: ['nl'] });
  try {
    const ev = await ask(nlOnly.url, { question: 'What is TaktX Flow?', speak: true });
    assert.equal(ev[0][1].speech, false);
    assert.ok(!ev.some(([e]) => e === 'audio'));
  } finally { await nlOnly.close(); }
});

test('mistral speech: pronunciation hints only for words in the text ("TaktX" is said "taktiks")', async () => {
  const bodies = [];
  const tts = createMistralTts({ baseUrl: 'x', apiKey: 'k', model: 'm', voices: { nl: 'v' }, phonemeHints: { TaktX: ['t', 'ɛ', 'k', 't', 'ɪ', 'k', 's'] },
    fetchImpl: async (url, init) => { bodies.push(JSON.parse(init.body)); return new Response('', { headers: { 'content-type': 'text/event-stream' } }); } });
  await tts.stream('Welkom bij TaktX.', { language: 'nl', onPcm() {} });
  await tts.stream('Welkom.', { language: 'nl', onPcm() {} });
  assert.deepEqual(bodies[0].phoneme_hints, { TaktX: ['t', 'ɛ', 'k', 't', 'ɪ', 'k', 's'] });
  assert.equal('phoneme_hints' in bodies[1], false);
  const { loadConfig } = await import('../../../assistant/src/config.mjs');
  const hints = loadConfig({}).voice.mistral.phonemeHints;
  assert.equal(hints['*'].TaktX.join(''), 'tɑktɪks');
  assert.equal(hints.en.TaktX.join(''), 'tæktɪks');
  assert.equal(hints.nl.GOESB.join(''), 'ɣusbi');
  assert.equal(hints.en.GOESB.join(''), 'gusbi');
  // per language: in Dutch "Eric" is "Eerik"; the English voice keeps its own "Eric"
  const sent = [];
  const per = createMistralTts({ baseUrl: 'x', apiKey: 'k', model: 'm', voices: { nl: 'lotte', en: 'oliver' }, phonemeHints: hints,
    fetchImpl: async (url, init) => { sent.push(JSON.parse(init.body).phoneme_hints ?? {}); return new Response('', { headers: { 'content-type': 'text/event-stream' } }); } });
  await per.stream('Eric Hendriks richtte TaktX op.', { language: 'nl', onPcm() {} });
  await per.stream('Eric Hendriks founded TaktX.', { language: 'en', onPcm() {} });
  await per.stream('Erica en Ericsson.', { language: 'nl', onPcm() {} });
  assert.deepEqual(Object.keys(sent[0]).sort(), ['Eric', 'TaktX']);
  assert.equal(sent[0].Eric.join(''), 'erɪk');
  assert.deepEqual(Object.keys(sent[1]), ['TaktX']);
  assert.deepEqual(sent[2], {}, 'only the whole word');
});
