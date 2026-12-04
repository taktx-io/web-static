// Voice barge-in: talking over a spoken answer interrupts it and starts the next turn.
// The fake microphone plays fixtures/barge.wav once: 0.6 s silence, a 1.4 s turn, 2.6 s silence
// (the answer starts speaking), then 1.2 s of talking over it, then silence. Endpoints are stubbed.
// Echo of the voice through real speakers is not simulated here: that needs a real device.
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures.mjs';

const BARGE = fileURLToPath(new URL('./fixtures/barge.wav', import.meta.url));
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${BARGE}%noloop`, '--autoplay-policy=no-user-gesture-required'] }, permissions: ['microphone'] });

const ANSWER = 'TaktX Flow is a BPMN engine that runs on Kafka [1]. It needs no separate database for its state. ';
const CUT = ANSWER.indexOf('It needs');
const SHOWN = ANSWER.replace(' [1]', '').trim(); // source markers are not shown
function tone(seconds) {
  const n = Math.round(24000 * seconds); const b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / 24000) * 3000), i * 2);
  return b.toString('base64');
}
function spokenAnswer() {
  const ev = (e, d) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
  return ev('meta', { lang: 'en', provider: 'mock', mock: false, speech: true, sources: [{ n: 1, path: 'products/flow/README.md', title: 'TaktX Flow', url: '/en/products/flow/' }] })
    + ev('delta', { t: ANSWER })
    + ev('say', { seq: 0, start: 0, end: CUT }) + ev('audio', { seq: 0, pcm: tone(2.5), rate: 24000 }) + ev('audio-end', { seq: 0 })
    + ev('say', { seq: 1, start: CUT, end: ANSWER.length }) + ev('audio', { seq: 1, pcm: tone(2.5), rate: 24000 }) + ev('audio-end', { seq: 1 })
    + ev('done', { sig: 'test' }) + ev('speech-done', {});
}

test('talking over the answer stops it, shows the whole text and starts the next turn', async ({ page }) => {
  const asks = []; const turns = [];
  await page.route('**/api/assistant/voice', (r) => r.fulfill({ json: { stt: true, tts: true, sttLanguages: ['en'], ttsLanguages: ['en'], maxSeconds: 20 } }));
  await page.route('**/api/assistant/voice/transcribe?*', (r) => {
    if (r.request().url().includes('partial=1')) return r.fulfill({ json: { text: '' } });
    turns.push(r.request().postDataBuffer()?.length ?? 0);
    return r.fulfill({ json: { text: turns.length === 1 ? 'What is TaktX Flow?' : 'And does it need a database?' } });
  });
  await page.route('**/api/assistant/ask', (r) => { asks.push(r.request().postDataJSON()); return r.fulfill({ body: spokenAnswer(), headers: { 'content-type': 'text/event-stream' } }); });
  await page.goto('/en/');
  await page.locator('.mic').click();
  await expect(page.locator('#status')).toContainText('speaking', { timeout: 10_000 });
  // the visitor talks over it: the answer stops (its whole text shown) and their words become the next question
  await expect.poll(() => asks.length, { timeout: 10_000 }).toBe(2);
  expect(asks[1]).toMatchObject({ question: 'And does it need a database?', speak: true });
  expect(turns[1]).toBeGreaterThan(16000 * 2 * 0.8); // the start of what they said was kept
  await expect(page.locator('.term-block .executed', { hasText: 'ask What is TaktX Flow?' })).toHaveCount(1);
  const firstAnswer = page.locator('.term-block', { hasText: 'ask What is TaktX Flow?' }).locator('.ai-text');
  await expect(firstAnswer).toHaveText(SHOWN);
});
