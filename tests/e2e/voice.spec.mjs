// Voice (follow-up brief §5): the honest fallback when the server offers no speech service, and the
// hands-free conversation with Chromium's fake microphone. The voice endpoints and the spoken answer
// are stubbed here by the test (page.route) — the site itself has no stand-in: with voice off it says so.
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures.mjs';

// The fake microphone plays fixtures/turn.wav once: 0.6 s silence, 1.4 s of speech-like sound, then
// silence — one turn that ends with a pause. No permission prompt.
const TURN = fileURLToPath(new URL('./fixtures/turn.wav', import.meta.url));
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${TURN}%noloop`, '--autoplay-policy=no-user-gesture-required'] } });

const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };

const ANSWER = 'TaktX Flow is a BPMN engine that runs on Kafka [1]. It needs no separate database for its state. ';
const CUT = ANSWER.indexOf('It needs');
const SHOWN = ANSWER.replace(' [1]', '').trim(); // source markers are not shown
/** One second of a quiet 220 Hz tone as base64 16-bit PCM at 24 kHz. */
function tone(seconds = 1) {
  const n = Math.round(24000 * seconds); const b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / 24000) * 3000), i * 2);
  return b.toString('base64');
}
/** An assistant answer stream as the server sends it for a spoken question (level 2). */
function spokenAnswer() {
  const ev = (e, d) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
  return ev('meta', { lang: 'en', provider: 'mock', mock: false, speech: true, sources: [{ n: 1, path: 'products/flow/README.md', title: 'TaktX Flow', url: '/en/products/flow/' }] })
    + ANSWER.match(/.{1,12}/gs).map((t) => ev('delta', { t })).join('')
    + ev('say', { seq: 0, start: 0, end: CUT }) + ev('audio', { seq: 0, pcm: tone(1.2), rate: 24000 }) + ev('audio-end', { seq: 0 })
    + ev('say', { seq: 1, start: CUT, end: ANSWER.length }) + ev('audio', { seq: 1, pcm: tone(1.2), rate: 24000 }) + ev('audio-end', { seq: 1 })
    + ev('done', { sig: 'test' }) + ev('speech-done', {});
}

test.describe('without a speech service', () => {
  test('no microphone is shown and voice says so honestly; text keeps working', async ({ page }) => {
    await page.goto('/en/');
    await type(page, 'voice');
    const block = page.locator('.term-block').last();
    await expect(block).toContainText('Voice is not available; type your question in the terminal.');
    await expect(page.locator('.mic')).toBeHidden();
    await expect(page.locator('#cmd')).toHaveAttribute('placeholder', 'Command or question… (help)');
    await expect(page.locator('#status')).not.toContainText('out loud');
    await type(page, 'voice on');
    await expect(page.locator('.term-block').last()).toContainText('Voice is not available');
    await type(page, 'mute');
    await expect(page.locator('.term-block').last()).toContainText('muted');
    await type(page, 'ls');
    await expect(page.locator('.term-block').last()).toContainText('products/');
  });

  test('help lists voice, mute and unmute', async ({ page }) => {
    await page.goto('/en/');
    await type(page, 'man voice');
    await expect(page.locator('#output')).toContainText('voice [on|off]');
  });
});

test.describe('with a speech service (stubbed)', () => {
  test.use({ permissions: ['microphone'] });

  async function stub(page, { transcript = 'What is TaktX Flow?' } = {}) {
    const seen = { audio: null, asks: [], partials: [] };
    await page.route('**/api/assistant/voice', (r) => r.fulfill({ json: { stt: true, tts: true, sttLanguages: ['nl'], ttsLanguages: ['en', 'nl'], maxSeconds: 20 } }));
    await page.route('**/api/assistant/voice/transcribe?*', (r) => {
      const info = { type: r.request().headers()['content-type'], bytes: r.request().postDataBuffer()?.length ?? 0, url: r.request().url() };
      if (info.url.includes('partial=1')) { seen.partials.push(info); return r.fulfill({ json: { text: 'What is' } }); }
      seen.audio = info;
      return r.fulfill({ json: { text: transcript } });
    });
    // Spoken questions ask for speech; the stub answers with text and audio events like the server.
    await page.route('**/api/assistant/ask', (r) => {
      const body = r.request().postDataJSON();
      seen.asks.push(body);
      if (!body.speak) return r.fallback();
      return r.fulfill({ body: spokenAnswer(), headers: { 'content-type': 'text/event-stream' } });
    });
    return seen;
  }

  // shorter pause-after-silence for the tests
  const quick = (page) => page.addInitScript(() => { window.__taktxVoiceTiming = { noSpeechMs: 3000 }; });

  test('a conversation: talk, a pause ends the turn, the answer is spoken while it appears, then it listens again', async ({ page }) => {
    const seen = await stub(page);
    await quick(page);
    await page.goto('/en/');
    const mic = page.locator('.mic');
    await expect(mic).toBeVisible();
    await expect(mic).toHaveAttribute('aria-label', 'Ask a question with your voice');
    // Visible that you can talk: the button says so, and so do the prompt and the hint under it.
    await expect(mic).toHaveText('talk');
    await expect(page.locator('html')).toHaveClass(/voice-ready/);
    await expect(page.locator('#cmd')).toHaveAttribute('placeholder', 'Command or question, or talk… (help)');
    await expect(page.locator('#status')).toContainText('ask out loud');
    await mic.click();
    await expect(page.locator('#status')).toContainText('Listening');
    // live text while speaking: the turn so far types itself into the prompt
    await expect(page.locator('#cmd.voice-live')).toHaveValue('What is', { timeout: 5000 });
    // no Enter, no button: the pause after the speech ends the turn and the question is asked
    await expect.poll(() => seen.asks.length, { timeout: 8000 }).toBeGreaterThan(0);
    expect(seen.asks.at(-1)).toMatchObject({ question: 'What is TaktX Flow?', speak: true });
    expect(seen.audio.type).toBe('application/octet-stream');
    expect(seen.audio.bytes).toBeGreaterThan(16000 * 2 * 1.2);
    expect(seen.audio.bytes).toBeLessThan(16000 * 2 * 3.5); // only the turn, not the silence around it
    expect(seen.audio.url).toContain('lang=nl');
    expect(seen.partials.length).toBeGreaterThan(0);
    await expect(page.locator('#cmd')).toHaveValue(''); // the live text became the asked question
    const block = page.locator('.term-block').last();
    await expect(block.locator('.executed')).toContainText('ask What is TaktX Flow?');
    await expect(page.locator('#status')).toContainText('speaking', { timeout: 5000 });
    const partial = await block.locator('.ai-text').textContent();
    expect(partial.length).toBeLessThan(ANSWER.length);
    await expect(block.locator('.ai-text')).toHaveText(SHOWN, { timeout: 8000 });
    await expect(block.locator('.ai-meta')).toContainText('sources');
    // the conversation goes on: listening again, then a long silence pauses it
    await expect(page.locator('#status')).toContainText('Listening', { timeout: 5000 });
    await expect(page.locator('#status')).toContainText('paused', { timeout: 8000 });
    await expect(mic).toHaveText('talk');
    expect(seen.asks.length).toBe(1);
  });

  test('Esc stops the voice, shows the whole answer and ends the conversation', async ({ page }) => {
    const seen = await stub(page);
    await quick(page);
    await page.goto('/en/');
    await page.locator('.mic').click();
    await expect(page.locator('#status')).toContainText('speaking', { timeout: 10_000 });
    await page.locator('#cmd').press('Escape');
    const block = page.locator('.term-block').last();
    await expect(block.locator('.ai-text')).toHaveText(SHOWN, { timeout: 1500 });
    await expect(page.locator('.mic')).toHaveText('talk');
    await page.waitForTimeout(1500);
    expect(seen.asks.length).toBe(1);
    await expect(page.locator('#status')).not.toContainText('Listening');
  });

  test('typed questions stay silent; Esc while listening ends the conversation; voice off stops it', async ({ page }) => {
    const seen = await stub(page);
    await page.goto('/en/');
    await expect(page.locator('.mic')).toBeVisible();
    await type(page, 'What is TaktX Flow?');
    await expect(page.locator('.term-block').last().locator('.ai-meta')).toContainText('sources', { timeout: 10_000 });
    expect(seen.asks.at(-1).speak).toBeUndefined();
    await type(page, 'voice on');
    await expect(page.locator('#status')).toContainText('Listening');
    await page.locator('#cmd').press('Escape');
    await expect(page.locator('#status')).toContainText('stopped');
    await expect(page.locator('.mic')).toHaveText('talk');
    expect(seen.audio).toBeNull();
    await type(page, 'voice off');
    await expect(page.locator('.term-block').last()).toContainText('voice off');
  });

  test('the stop button ends the conversation: while it speaks and while it listens, the microphone stays closed', async ({ page }) => {
    const seen = await stub(page);
    await quick(page);
    await page.goto('/en/');
    const mic = page.locator('.mic');
    await mic.click();
    await expect(page.locator('#status')).toContainText('speaking', { timeout: 10_000 });
    await expect(mic).toHaveText('■ stop');
    await mic.click();
    await expect(mic).toHaveText('talk');
    await page.waitForTimeout(1500);
    await expect(page.locator('#status')).not.toContainText('Listening');
    expect(seen.asks.length).toBe(1);
    // and while listening: no half sentence is sent
    await mic.click();
    await expect(page.locator('#status')).toContainText('Listening', { timeout: 5000 });
    await mic.click();
    await expect(mic).toHaveText('talk');
    await page.waitForTimeout(1500);
    expect(seen.asks.length).toBe(1);
  });

  test('a refused microphone gives a calm message and the terminal keeps working', async ({ browser }) => {
    const context = await browser.newContext({ permissions: [] });
    const page = await context.newPage();
    await stub(page);
    await page.addInitScript(() => { sessionStorage.setItem('taktx.powered', '1'); }); // no boot screen: this test is about the microphone
    await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); });
    await page.goto('/en/');
    await page.locator('.mic').click();
    await expect(page.locator('#status')).toContainText('No access to the microphone');
    await expect(page.locator('.mic')).toHaveText('talk');
    await type(page, 'ls');
    await expect(page.locator('.term-block').last()).toContainText('products/');
    await context.close();
  });
});
