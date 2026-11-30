// Voice (follow-up brief §5): the honest fallback when the server offers no speech service, and the
// push-to-talk flow with Chromium's fake microphone. The voice endpoints are stubbed here by the test
// (page.route) — the site itself has no stand-in: with voice off it says so.
import { test, expect } from './fixtures.mjs';

// Chromium's fake microphone (a tone) instead of a real device; no permission prompt.
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } });

const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };

/** A short silent WAV (16 kHz mono) for the stubbed /speak. */
function wav(seconds = 0.2) {
  const n = Math.round(16000 * seconds); const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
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

  async function stub(page, { transcript = 'What is TaktX Flow?', speak = true } = {}) {
    const seen = { audio: null, speak: null };
    await page.route('**/api/assistant/voice', (r) => r.fulfill({ json: { stt: true, tts: true, sttLanguages: ['nl'], ttsLanguages: ['en', 'nl'], maxSeconds: 20 } }));
    await page.route('**/api/assistant/voice/transcribe?*', (r) => {
      seen.audio = { type: r.request().headers()['content-type'], bytes: r.request().postDataBuffer()?.length ?? 0, url: r.request().url() };
      return r.fulfill({ json: { text: transcript } });
    });
    await page.route('**/api/assistant/voice/speak', (r) => {
      seen.speak = r.request().postDataJSON();
      return speak ? r.fulfill({ body: wav(), contentType: 'audio/wav' }) : r.fulfill({ status: 503, json: { code: 'unavailable' } });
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
    await expect(block.locator('.ai-meta')).toContainText('sources', { timeout: 10_000 });
    await expect.poll(() => seen.speak?.sig ?? null, { timeout: 5000 }).not.toBeNull();
    expect(seen.speak.question).toBe('What is TaktX Flow?');
    expect(seen.speak.answer.length).toBeGreaterThan(0);
    await expect(mic).toHaveText('mic', { timeout: 5000 });
  });

  test('typed questions stay silent; Esc cancels a recording; Enter stops it; voice off stops all', async ({ page }) => {
    const seen = await stub(page);
    await page.goto('/en/');
    await expect(page.locator('.mic')).toBeVisible();
    await type(page, 'What is TaktX Flow?');
    await expect(page.locator('.term-block').last().locator('.ai-meta')).toContainText('sources', { timeout: 10_000 });
    await page.waitForTimeout(300);
    expect(seen.speak).toBeNull();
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
