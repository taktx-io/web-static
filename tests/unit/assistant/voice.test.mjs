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
