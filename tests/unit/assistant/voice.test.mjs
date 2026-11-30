// Voice (follow-up brief §5, ADR 0008): the recogniser client against a fake recogniser that speaks
// the same wire protocol, the Piper client, and the voice endpoints. No real speech service.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRecogniser, BLOCK_BYTES } from '../../../assistant/src/voice/recogniser.mjs';
import { createPiper, speakable } from '../../../assistant/src/voice/tts.mjs';
import { createVoice } from '../../../assistant/src/voice/routes.mjs';
import { createSigner } from '../../../assistant/src/guard.mjs';
import { loadConfig } from '../../../assistant/src/config.mjs';
import { startFakeRecogniser } from './fake-recogniser.mjs';

const pcm = (seconds) => new Uint8Array(Math.round(seconds * 16000) * 2);
const WAV = new Uint8Array([...Buffer.from('RIFF'), ...new Array(60).fill(0)]);

test('recogniser client: Bearer key, begin → PCM blocks ≤ 64 KiB → end, returns the final text', async () => {
  const fake = await startFakeRecogniser({ text: '  Wat doet TaktX Flow?  ' });
  try {
    const r = createRecogniser({ url: fake.url, key: 'test-key' });
    assert.equal(await r.transcribe(pcm(2), { language: 'nl' }), 'Wat doet TaktX Flow?');
    assert.equal(fake.received.auth, 'Bearer test-key');
    assert.deepEqual(fake.received.begin, { type: 'begin', language: 'nl', rate: 16000, short: false });
    assert.equal(fake.received.bytes, 64000);
    assert.ok(fake.received.maxBlock <= BLOCK_BYTES && BLOCK_BYTES <= 65536);
  } finally { await fake.close(); }
});

test('recogniser client: wrong key, unknown language, engine error and timeout become clear codes', async () => {
  const fake = await startFakeRecogniser();
  try {
    await assert.rejects(createRecogniser({ url: fake.url, key: 'wrong' }).transcribe(pcm(1), { language: 'nl' }), { code: 'auth' });
    await assert.rejects(createRecogniser({ url: fake.url, key: 'test-key' }).transcribe(pcm(1), { language: 'en' }), { code: 'language' });
  } finally { await fake.close(); }
  const failing = await startFakeRecogniser({ behaviour: 'error' });
  try { await assert.rejects(createRecogniser({ url: failing.url, key: 'test-key' }).transcribe(pcm(1), { language: 'nl' }), { code: 'recogniser' }); } finally { await failing.close(); }
  const silent = await startFakeRecogniser({ behaviour: 'silent' });
  try { await assert.rejects(createRecogniser({ url: silent.url, key: 'test-key', timeoutMs: 300 }).transcribe(pcm(1), { language: 'nl' }), { code: 'timeout' }); } finally { await silent.close(); }
  await assert.rejects(createRecogniser({ url: 'ws://127.0.0.1:9/v1/recognise', key: 'k' }).transcribe(pcm(1), { language: 'nl' }), (e) => ['connect', 'closed'].includes(e.code));
  const ctl = new AbortController(); ctl.abort();
  await assert.rejects(createRecogniser({ url: 'ws://127.0.0.1:9/', key: 'k' }).transcribe(pcm(1), { language: 'nl', signal: ctl.signal }), { code: 'cancelled' });
});

test('piper client: posts text, voice and pace; only a WAV comes back; spoken text is cleaned', async () => {
  let sent = null;
  const fetchImpl = async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return new Response(WAV, { status: 200 }); };
  const p = createPiper({ url: 'http://piper:5000/', voices: { nl: 'nl_NL-alex-medium' }, lengthScale: 1.1, fetchImpl });
  assert.equal((await p.speak('Hallo.', { language: 'nl' })).length, WAV.length);
  assert.deepEqual(sent.body, { text: 'Hallo.', voice: 'nl_NL-alex-medium', length_scale: 1.1 });
  await assert.rejects(p.speak('Hello.', { language: 'en' }), { code: 'language' });
  const bad = createPiper({ url: 'x', voices: { nl: 'v' }, fetchImpl: async () => new Response('<html>', { status: 200 }) });
  await assert.rejects(bad.speak('x', { language: 'nl' }), { code: 'tts' });
  assert.equal(speakable('TaktX Flow draait op **Kafka** [1]. Zie https://taktx.io/flow/ [2].'), 'TaktX Flow draait op Kafka . Zie .');
  assert.ok(speakable('Een zin. '.repeat(400), 100).length <= 100);
});

async function serve(env, deps = {}) {
  const config = loadConfig({ VOICE_PROVIDER: 'recogniser', VOICE_RECOGNISER_URL: 'ws://unused', VOICE_RECOGNISER_KEY: 'k', VOICE_TTS_URL: 'http://unused', VOICE_TTS_VOICES: 'nl=nl_NL-alex-medium', ...env });
  const signer = createSigner('secret');
  const logs = [];
  const handle = createVoice({ config, signer, log: (e) => logs.push(e), ...deps });
  const server = createServer((req, res) => handle(req, res, new URL(req.url, 'http://x')));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/api/assistant/voice`;
  return { base, signer, logs, close: () => new Promise((r) => server.close(r)) };
}

test('voice endpoints: off by default, honest capabilities, nothing pretends to listen', async () => {
  const config = loadConfig({});
  assert.equal(config.voice.provider, 'off');
  const handle = createVoice({ config, signer: createSigner('s') });
  const server = createServer((req, res) => handle(req, res, new URL(req.url, 'http://x')));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/api/assistant/voice`;
  try {
    assert.deepEqual(await (await fetch(base)).json(), { stt: false, tts: false, sttLanguages: [], ttsLanguages: [], maxSeconds: 20 });
    const r = await fetch(`${base}/transcribe?lang=nl`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: pcm(1) });
    assert.equal(r.status, 503);
  } finally { await new Promise((r) => server.close(r)); }
});

test('voice endpoints: transcribe through the recogniser; limits on origin, length, language and rate', async () => {
  const fake = await startFakeRecogniser({ languages: ['nl-NL'] });
  const s = await serve({ VOICE_RECOGNISER_URL: fake.url, VOICE_RECOGNISER_KEY: 'test-key', VOICE_MAX_SECONDS: '2', VOICE_RATE_PER_MINUTE: '3' });
  const post = (q, body, headers = {}) => fetch(`${s.base}/transcribe${q}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', ...headers }, body });
  try {
    const caps = await (await fetch(s.base)).json();
    assert.deepEqual(caps, { stt: true, tts: true, sttLanguages: ['nl'], ttsLanguages: ['nl'], maxSeconds: 2 });
    const ok = await post('?lang=nl', pcm(1.5));
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { text: 'Wat doet TaktX Flow?' });
    assert.equal((await post('?lang=nl', pcm(3))).status, 413);
    assert.equal((await post('?lang=en', pcm(1))).status, 400);
    assert.equal((await post('?lang=nl', pcm(1), { origin: 'https://evil.example' })).status, 403);
    assert.equal((await post('?lang=nl', pcm(1))).status, 429, 'per-visitor limit');
    assert.equal(fake.received.begin.language, 'nl-NL', 'site language mapped to the recogniser locale');
    assert.ok(s.logs.every((l) => !('text' in l) && !('question' in l)), 'logs carry no text');
  } finally { await s.close(); await fake.close(); }
});

test('voice endpoints: speak reads aloud only answers this server signed', async () => {
  let spoken = null;
  const tts = { languages: ['nl'], speak: async (text) => { spoken = text; return WAV; } };
  const s = await serve({}, { tts, recogniser: { transcribe: async () => '' } });
  const post = (body) => fetch(`${s.base}/speak`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const question = 'Wat is Flow?'; const answer = 'Een BPMN-engine op Kafka [1].';
    const good = await post({ question, answer, sig: s.signer.sign(question, answer), lang: 'nl' });
    assert.equal(good.status, 200);
    assert.equal(good.headers.get('content-type'), 'audio/wav');
    assert.equal(spoken, 'Een BPMN-engine op Kafka .');
    assert.equal((await post({ question, answer: 'Anything I like', sig: s.signer.sign(question, answer), lang: 'nl' })).status, 403);
    assert.equal((await post({ question, answer, lang: 'nl' })).status, 403);
    assert.equal((await post({ question, answer, sig: s.signer.sign(question, answer), lang: 'en' })).status, 400);
  } finally { await s.close(); }
});

// ---- Mistral Voxtral (VOICE_PROVIDER=mistral) ----
import { createMistralStt, createMistralTts, pcmToWav } from '../../../assistant/src/voice/mistral.mjs';
import { voiceServices } from '../../../assistant/src/voice/routes.mjs';
import { createBudget } from '../../../assistant/src/limits.mjs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('mistral transcription: multipart {model, language, file: WAV} with the key, text back', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    const f = init.body;
    const file = f.get('file');
    seen = { url, auth: init.headers.authorization, model: f.get('model'), language: f.get('language'), bias: f.get('context_bias'), name: file.name, type: file.type, head: Buffer.from(await file.arrayBuffer()).subarray(0, 4).toString() };
    return Response.json({ text: ' Wat is TaktX Flow? ' });
  };
  const stt = createMistralStt({ baseUrl: 'https://api.mistral.ai/v1/', apiKey: 'sk-test', model: 'voxtral-mini-latest', contextBias: ['TaktX', 'Kafka'], fetchImpl });
  assert.equal(await stt.transcribe(pcm(1), { language: 'nl' }), 'Wat is TaktX Flow?');
  assert.deepEqual(seen, { url: 'https://api.mistral.ai/v1/audio/transcriptions', auth: 'Bearer sk-test', model: 'voxtral-mini-latest', language: 'nl', bias: 'TaktX,Kafka', name: 'utterance.wav', type: 'audio/wav', head: 'RIFF' });
  const wavHead = pcmToWav(pcm(1));
  assert.equal(wavHead.readUInt32LE(24), 16000); assert.equal(wavHead.length, 44 + 32000);
  for (const [status, code] of [[401, 'auth'], [429, 'upstream-rate'], [500, 'upstream']]) {
    const s = createMistralStt({ baseUrl: 'x', apiKey: 'k', model: 'm', fetchImpl: async () => new Response('{}', { status }) });
    await assert.rejects(s.transcribe(pcm(1), { language: 'nl' }), { code });
  }
  const bad = createMistralStt({ baseUrl: 'x', apiKey: 'k', model: 'm', fetchImpl: async () => Response.json({ nope: 1 }) });
  await assert.rejects(bad.transcribe(pcm(1), { language: 'nl' }), { code: 'protocol' });
});

test('mistral speech: JSON request with model, input and voice; WAV bytes or base64 JSON accepted', async () => {
  let sent = null;
  const raw = createMistralTts({ baseUrl: 'https://api.mistral.ai/v1', apiKey: 'k', model: 'voxtral-mini-tts-3-0', voices: { nl: 'voice-nl' },
    fetchImpl: async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return new Response(WAV, { headers: { 'content-type': 'audio/wav' } }); } });
  assert.equal((await raw.speak('Hallo.', { language: 'nl' })).length, WAV.length);
  assert.deepEqual(sent, { url: 'https://api.mistral.ai/v1/audio/speech', body: { model: 'voxtral-mini-tts-3-0', input: 'Hallo.', voice_id: 'voice-nl', response_format: 'wav' } });
  const b64 = createMistralTts({ baseUrl: 'x', apiKey: 'k', model: 'm', voices: { nl: 'v' }, fetchImpl: async () => Response.json({ audio_data: Buffer.from(WAV).toString('base64') }) });
  assert.equal((await b64.speak('Hallo.', { language: 'nl' })).length, WAV.length);
  await assert.rejects(b64.speak('Hello.', { language: 'en' }), { code: 'language' });
  const junk = createMistralTts({ baseUrl: 'x', apiKey: 'k', model: 'm', voices: { nl: 'v' }, fetchImpl: async () => new Response('mp3?', { headers: { 'content-type': 'audio/mpeg' } }) });
  await assert.rejects(junk.speak('x', { language: 'nl' }), { code: 'protocol' });
});

test('mistral config: off without a key; Dutch and English; no voice assumed for reading aloud', () => {
  assert.equal(voiceServices(loadConfig({ VOICE_PROVIDER: 'mistral' })).kind, 'off');
  const c = loadConfig({ VOICE_PROVIDER: 'mistral', MISTRAL_API_KEY: 'k' });
  const s = voiceServices(c);
  assert.equal(s.kind, 'mistral'); assert.equal(s.paid, true); assert.equal(s.tts, null);
  assert.deepEqual(c.voice.sttLocales, { nl: 'nl', en: 'en' });
  assert.deepEqual(voiceServices(loadConfig({ VOICE_PROVIDER: 'mistral', MISTRAL_API_KEY: 'k', VOICE_MISTRAL_TTS_VOICES: 'nl=a,en=b' })).tts.languages, ['nl', 'en']);
  assert.equal(loadConfig({ VOICE_PROVIDER: 'mistral', MISTRAL_API_KEY: 'a', VOICE_MISTRAL_API_KEY: 'b' }).voice.mistral.apiKey, 'b');
});

test('mistral voice counts towards the monthly ceiling and stops when it is reached', async () => {
  const budget = createBudget({ stateDir: mkdtempSync(join(tmpdir(), 'b-')), monthlyBudget: 0.001, priceInputPerM: 0, priceOutputPerM: 0 });
  const recogniser = { transcribe: async () => 'Wat is Flow?' };
  const s = await serve({ VOICE_PROVIDER: 'mistral', MISTRAL_API_KEY: 'k', VOICE_PRICE_STT_PER_MIN: '0.06' }, { recogniser, budget, paid: true });
  const post = () => fetch(`${s.base}/transcribe?lang=en`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: pcm(1) });
  try {
    assert.equal((await post()).status, 200);
    assert.ok(budget.spent >= 0.001);
    assert.equal((await post()).status, 429);
  } finally { await s.close(); }
});
