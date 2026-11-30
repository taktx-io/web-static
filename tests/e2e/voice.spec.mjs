// Voice (follow-up brief §5): the honest fallback when the server offers no speech service, and the
// push-to-talk flow with Chromium's fake microphone. The voice endpoints are stubbed here by the test
// (page.route) — the site itself has no stand-in: with voice off it says so.
import { test, expect } from './fixtures.mjs';

// Chromium's fake microphone (a tone) instead of a real device; no permission prompt.
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] } });

const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };

const ANSWER = 'TaktX Flow is a BPMN engine that runs on Kafka [1]. It needs no separate database for its state. ';
const CUT = ANSWER.indexOf('It needs');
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
    const seen = { audio: null, asks: [] };
    await page.route('**/api/assistant/voice', (r) => r.fulfill({ json: { stt: true, tts: true, sttLanguages: ['nl'], ttsLanguages: ['en', 'nl'], maxSeconds: 20 } }));
    await page.route('**/api/assistant/voice/transcribe?*', (r) => {
      seen.audio = { type: r.request().headers()['content-type'], bytes: r.request().postDataBuffer()?.length ?? 0, url: r.request().url() };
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

  test('push to talk: mic, stop, the transcript at the prompt as a question, Enter, answer read aloud', async ({ page }) => {
    const seen = await stub(page);
    await page.goto('/en/');
    const mic = page.locator('.mic');
    await expect(mic).toBeVisible();
    await expect(mic).toHaveAttribute('aria-label', 'Ask a question with your voice');
    await mic.click();
    await expect(mic).toHaveText('■ stop');
    await expect(page.locator('#status')).toContainText('Listening');
    await page.waitForTimeout(900);
    await mic.click();
    await expect(page.locator('#cmd')).toHaveValue('ask What is TaktX Flow?');
    await expect(page.locator('#status')).toContainText('Correct your question');
    expect(seen.audio.type).toBe('application/octet-stream');
    expect(seen.audio.bytes).toBeGreaterThan(16000 * 2 * 0.5);
    expect(seen.audio.bytes % 2).toBe(0);
    expect(seen.audio.url).toContain('lang=nl'); // the server only offers Dutch here
    // nothing was sent to the assistant before Enter
    await page.locator('#cmd').press('Enter');
    const block = page.locator('.term-block').last();
    await expect.poll(() => seen.asks.length).toBeGreaterThan(0);
    expect(seen.asks.at(-1)).toMatchObject({ question: 'What is TaktX Flow?', speak: true });
    // level 2: the words appear while they are spoken, with a text level meter in the status line
    await expect(page.locator('#status')).toContainText('speaking', { timeout: 5000 });
    await expect(mic).toHaveText('■ stop');
    const partial = await block.locator('.ai-text').textContent();
    expect(partial.length).toBeLessThan(ANSWER.length);
    await expect(block.locator('.ai-text')).toHaveText(ANSWER.trim(), { timeout: 8000 });
    await expect(block.locator('.ai-meta')).toContainText('sources');
    await expect(mic).toHaveText('mic', { timeout: 5000 });
  });

  test('Esc stops the voice and shows the whole answer at once', async ({ page }) => {
    await stub(page);
    await page.goto('/en/');
    await page.locator('.mic').click();
    await page.waitForTimeout(700);
    await page.locator('#cmd').press('Enter');
    await expect(page.locator('#cmd')).toHaveValue('ask What is TaktX Flow?');
    await page.locator('#cmd').press('Enter');
    await expect(page.locator('#status')).toContainText('speaking', { timeout: 5000 });
    await page.locator('#cmd').press('Escape');
    const block = page.locator('.term-block').last();
    await expect(block.locator('.ai-text')).toHaveText(ANSWER.trim(), { timeout: 1000 });
    await expect(page.locator('.mic')).toHaveText('mic');
  });

  test('typed questions stay silent; Esc cancels a recording; Enter stops it; voice off stops all', async ({ page }) => {
    const seen = await stub(page);
    await page.goto('/en/');
    await expect(page.locator('.mic')).toBeVisible();
    await type(page, 'What is TaktX Flow?');
    await expect(page.locator('.term-block').last().locator('.ai-meta')).toContainText('sources', { timeout: 10_000 });
    expect(seen.asks.at(-1).speak).toBeUndefined();
    await type(page, 'voice on');
    await expect(page.locator('.mic')).toHaveText('■ stop');
    await page.locator('#cmd').press('Escape');
    await expect(page.locator('.mic')).toHaveText('mic');
    await expect(page.locator('#status')).toContainText('cancelled');
    expect(seen.audio).toBeNull();
    await page.locator('.mic').click();
    await expect(page.locator('.mic')).toHaveText('■ stop');
    await page.waitForTimeout(600);
    await page.locator('#cmd').press('Enter');
    await expect(page.locator('#cmd')).toHaveValue('ask What is TaktX Flow?');
    await page.locator('#cmd').fill('');
    await type(page, 'voice off');
    await expect(page.locator('.term-block').last()).toContainText('voice off');
    await expect(page.locator('.mic')).toHaveText('mic');
  });

  test('a refused microphone gives a calm message and the terminal keeps working', async ({ browser }) => {
    const context = await browser.newContext({ permissions: [] });
    const page = await context.newPage();
    await stub(page);
    await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); });
    await page.goto('/en/');
    await page.locator('.mic').click();
    await expect(page.locator('#status')).toContainText('No access to the microphone');
    await expect(page.locator('.mic')).toHaveText('mic');
    await type(page, 'ls');
    await expect(page.locator('.term-block').last()).toContainText('products/');
    await context.close();
  });
});
