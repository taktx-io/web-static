// The stage brief's acceptance scenario (§12), automated. Typed against the labelled MOCK provider;
// spoken with the voice endpoints and the spoken answer stubbed (as in voice.spec.mjs), so the text
// and the stage follow the audio exactly. What only a real model can show (good directing, content
// that is right) is in the evaluation set, assistant/eval/.
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures.mjs';

// Chromium's fake microphone plays one spoken turn (fixtures/turn.wav); harmless for the typed test.
const TURN = fileURLToPath(new URL('./fixtures/turn.wav', import.meta.url));
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${TURN}%noloop`, '--autoplay-policy=no-user-gesture-required'] } });

const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };
const last = (page) => page.locator('.term-block').last();
const ids = (block) => block.locator('.scene .scene-item').evaluateAll((els) => els.map((e) => e.dataset.id));
const answered = (page) => expect(last(page).locator('.ai-meta .term-line').first()).toBeAttached({ timeout: 10_000 });

test('typed: a product, its technical depth on the same stage, another product, Explore and back (steps 1–8)', async ({ page }) => {
  const asks = [];
  page.on('request', (r) => { if (r.url().endsWith('/api/assistant/ask')) asks.push(r.postDataJSON()); });
  await page.goto('/'); // 1
  await type(page, 'Wat is Babbl?'); // 2
  await expect(last(page).locator('.scene-item[data-id="product:babbl"]')).toBeVisible({ timeout: 10_000 }); // 3
  await expect(last(page).locator('.scene-caption')).toHaveText('conceptbeeld');
  await answered(page);

  await type(page, 'Hoe werkt het technisch?'); // 4: no name, the topic carries
  await answered(page);
  expect(asks.at(-1).stage).toEqual(['product:babbl']);
  // 5: the same composition, not a new one; Babbl has no public technical figure, so nothing from Flow
  expect(await ids(last(page))).toEqual(['product:babbl']);
  await expect(last(page).locator('.scene-item.scene-enter')).toHaveCount(0);

  await type(page, 'En wat is TaktX Flow?'); // 6
  await answered(page);
  const flow = await ids(last(page)); // 7: a new presentation that fits
  expect(flow[0]).toBe('product:flow');
  expect(flow.some((id) => /^(diagram|chart):flow-/.test(id))).toBe(true);
  expect(flow).not.toContain('product:babbl');

  await type(page, 'Hoe werkt het technisch?'); // the deep dive on the same stage
  await answered(page);
  expect(asks.at(-1).stage).toEqual(flow);
  const deeper = await ids(last(page));
  for (const id of flow) expect(deeper).toContain(id);
  expect(deeper.length).toBeGreaterThan(flow.length);
  await expect(last(page).locator('.scene-item.is-focus .f-focus')).toHaveCount(1);

  await page.locator('.mode[data-mode="explore"]').click(); // 8
  await expect(last(page).locator('.scene')).toBeVisible();
  expect(await ids(last(page))).toEqual(deeper);
  await page.locator('.mode[data-mode="stage"]').click();
  await expect(last(page).locator('.scene')).toBeVisible();
  expect(await ids(last(page))).toEqual(deeper);
});

// ---- spoken (steps 9–10) ----
test.describe('spoken', () => {
  test.use({ permissions: ['microphone'] });

  const ANSWER = 'Flow runs entirely on Kafka [1]. Clients only talk to Kafka topics, never to the engine. The engine nodes are stateless workers. ';
  const S2 = ANSWER.indexOf('Clients'); const S3 = ANSWER.indexOf('The engine');
  function tone(seconds) {
    const n = Math.round(24000 * seconds); const b = Buffer.alloc(n * 2);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / 24000) * 3000), i * 2);
    return b.toString('base64');
  }
  const ev = (e, d) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
  const spoken = () => ev('meta', { lang: 'en', provider: 'fake', mock: false, speech: true, topic: 'products/flow/README.md', scene: ['product:flow'],
    sources: [{ n: 1, path: 'products/flow/README.md', title: 'TaktX Flow', url: '/en/products/flow/' }] })
    + ev('cue', { op: 'show', id: 'diagram:flow-architecture', at: 0 })
    + ev('cue', { op: 'focus', id: 'diagram:flow-architecture', part: 'kafka', at: S2 })
    + ev('cue', { op: 'focus', id: 'diagram:flow-architecture', part: 'engine', at: S3 })
    + ANSWER.match(/.{1,12}/gs).map((t) => ev('delta', { t })).join('')
    + [[0, S2], [S2, S3], [S3, ANSWER.length]].map(([start, end], seq) => ev('say', { seq, start, end }) + ev('audio', { seq, pcm: tone(1.2), rate: 24000 }) + ev('audio-end', { seq })).join('')
    + ev('done', { sig: 'test' }) + ev('speech-done', {});

  async function stub(page) {
    const asks = [];
    await page.route('**/api/assistant/voice', (r) => r.fulfill({ json: { stt: true, tts: true, sttLanguages: ['en'], ttsLanguages: ['en', 'nl'], maxSeconds: 20 } }));
    await page.route('**/api/assistant/voice/transcribe?*', (r) => r.fulfill({ json: { text: 'How is TaktX Flow built?' } }));
    await page.route('**/api/assistant/ask', (r) => {
      const body = r.request().postDataJSON(); asks.push(body);
      return body.speak ? r.fulfill({ body: spoken(), headers: { 'content-type': 'text/event-stream' } }) : r.fallback();
    });
    await page.addInitScript(() => { window.__taktxVoiceTiming = { noSpeechMs: 3000 }; });
    return asks;
  }
  const focusOf = (page) => last(page).locator('.scene .f-focus').evaluateAll((els) => els.map((e) => e.dataset.node));

  test('the stage follows the voice sentence by sentence (step 9)', async ({ page }) => {
    await stub(page);
    await page.goto('/en/');
    await page.locator('.mic').click();
    const block = last(page);
    await expect(page.locator('#status')).toContainText('speaking', { timeout: 10_000 });
    await expect(block.locator('.scene-item[data-id="diagram:flow-architecture"]')).toBeVisible();
    expect(await focusOf(page)).toEqual([]); // the first sentence: shown, nothing in focus yet
    await expect.poll(() => focusOf(page), { timeout: 4000 }).toEqual(['kafka']); // second sentence
    await expect.poll(() => focusOf(page), { timeout: 4000 }).toEqual(['engine']); // third
  });

  test('cut off while speaking: the stage never changes afterwards; the follow-up builds on what was seen (step 10)', async ({ page }) => {
    const asks = await stub(page);
    await page.goto('/en/');
    await page.locator('.mic').click();
    await expect(page.locator('#status')).toContainText('speaking', { timeout: 10_000 });
    await expect(last(page).locator('.scene-item[data-id="diagram:flow-architecture"]')).toBeVisible();
    await page.locator('#cmd').press('Escape');
    const block = last(page);
    await expect(block.locator('.ai-text')).toContainText('stateless workers', { timeout: 1500 }); // the whole text
    await page.waitForTimeout(3000); // longer than the rest of the audio would have taken
    expect(await focusOf(page)).toEqual([]);
    expect(await ids(block)).toEqual(['product:flow', 'diagram:flow-architecture']);
    await type(page, 'And how does it scale?');
    await expect.poll(() => asks.length).toBe(2);
    expect(asks.at(-1).stage).toEqual(['product:flow', 'diagram:flow-architecture']);
    await answered(page);
    const next = await ids(last(page));
    expect(next).toEqual(expect.arrayContaining(['product:flow', 'diagram:flow-architecture']));
  });
});
