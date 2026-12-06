// The stage beside an answer (ADR 0010, phase 3), against the labelled MOCK provider: the server's
// default scene at once, the mock's cues when the text reaches them, nothing of the model drawn.
import { createRequire } from 'node:module';
import { test, expect } from './fixtures.mjs';

const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

test('a Flow question: the product first, then the figure the cue names, with the part in focus', async ({ page }) => {
  await page.goto('/en/');
  await type(page, 'How fast is TaktX Flow, are there benchmarks?');
  const block = page.locator('.term-block').last();
  const scene = block.locator('.scene');
  await expect(scene.locator('.scene-item[data-id="product:flow"]')).toBeVisible({ timeout: 10_000 });
  await expect(scene.locator('.scene-product .scene-title')).toHaveText('TaktX Flow');
  const fig = scene.locator('.scene-item.scene-diagram, .scene-item.scene-chart');
  await expect(fig).toHaveCount(1, { timeout: 10_000 });
  await expect(fig).toHaveClass(/is-focus/, { timeout: 10_000 });
  await expect(fig.locator('.f-focus')).toHaveCount(1);
  await expect(fig.locator('figcaption a')).toHaveAttribute('href', /^\/flow\//);
  await expect(block.locator('.ai-text')).not.toContainText('STAGE');
  // the conversation keeps the scene: shown again from the panel after the page is left
  await expect(block.locator('.ai-related')).toBeVisible({ timeout: 10_000 });
  const id = await fig.getAttribute('data-id');
  await type(page, 'cd ~/about.md');
  await page.goto('/en/contact/');
  await page.locator('.mode[data-mode="stage"]').click();
  await page.locator('.talk-toggle').click();
  await page.locator('.talk-item').first().click();
  const again = page.locator('.term-block').last().locator('.scene');
  await expect(again.locator(`.scene-item[data-id="${id}"]`)).toBeVisible();
  await expect(again.locator('.f-focus')).toHaveCount(1);
});

test('a question about a client shows that experience; games get no stage', async ({ page }) => {
  await page.goto('/');
  await type(page, 'Wat deed Eric bij Rabobank?');
  const block = page.locator('.term-block').last();
  await expect(block.locator('.scene-item[data-id="experience:rabobank"]')).toBeVisible({ timeout: 10_000 });
  await expect(block.locator('.scene-kicker').first()).toHaveText('Ervaring');
  await type(page, 'Which games can I play?');
  const games = page.locator('.term-block').last();
  await expect(games.locator('.ai-related, .ai-meta .term-line')).not.toHaveCount(0, { timeout: 10_000 });
  await expect(games.locator('.scene')).toBeHidden();
});

test('cues from a scripted stream: invalid ids are ignored, a stopped answer drops what has not happened', async ({ page }) => {
  await page.goto('/en/');
  const sse = (events) => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  await page.route('**/api/assistant/ask', (route) => route.fulfill({
    status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' },
    body: sse([
      ['meta', { lang: 'en', provider: 'fake', mock: false, sources: [], topic: null, scene: ['product:flow', 'product:does-not-exist'] }],
      ['cue', { op: 'show', id: 'chart:flow-sustained', at: 0 }],
      ['cue', { op: 'show', id: 'quote:no-such-quote', at: 0 }],
      ['delta', { t: 'Two engine nodes start about 1,700 per second. ' }],
      ['cue', { op: 'focus', id: 'chart:flow-sustained', part: '2', at: 47 }],
      ['delta', { t: 'That is the sustained rate.' }],
      ['done', { sig: 'x' }],
    ]),
  }));
  await type(page, 'How fast?');
  const scene = page.locator('.term-block').last().locator('.scene');
  await expect(scene.locator('.scene-item')).toHaveCount(2);
  await expect(scene.locator('.scene-item[data-id="chart:flow-sustained"] [data-bar="1"]')).toHaveClass(/f-focus/);
  await expect(scene.locator('.scene-item[data-id="chart:flow-sustained"] [data-bar="0"]')).not.toHaveClass(/f-focus/);
});

test('the stage passes axe in both modes', async ({ page }) => {
  await page.goto('/en/');
  await type(page, 'How is TaktX Flow built?');
  await expect(page.locator('.term-block').last().locator('.scene-item.is-focus')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.term-block').last().locator('.ai-related')).toBeVisible({ timeout: 10_000 });
  for (const mode of ['stage', 'explore']) {
    await page.locator(`.mode[data-mode="${mode}"]`).click();
    await page.addScriptTag({ path: axePath });
    const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
      .violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`));
    expect(v, mode).toEqual([]);
  }
});

test('mode 80x25 shows the answer and its sources, without the stage or the podium rows', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'no room for 80x25 on a phone');
  await page.goto('/en/');
  await type(page, 'How fast is TaktX Flow?');
  await expect(page.locator('.term-block').last().locator('.scene-item.is-focus')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.term-block').last().locator('.ai-related')).toBeVisible({ timeout: 10_000 });
  await type(page, 'mode 80x25');
  const tty = page.locator('.tty');
  await expect(tty).toContainText('sources:');
  await expect(tty).not.toContainText('What this is about');
  await expect(tty).not.toContainText('PRODUCT');
});

test('with reduced motion the stage changes without glow or afterimage', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en/');
  const sse = (events) => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  await page.route('**/api/assistant/ask', (route) => route.fulfill({
    status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' },
    body: sse([
      ['meta', { lang: 'en', provider: 'fake', mock: false, sources: [], topic: null, scene: ['product:flow'] }],
      ['delta', { t: 'Flow is a BPMN engine. ' }],
      ['cue', { op: 'remove', id: 'product:flow', at: 23 }],
      ['cue', { op: 'show', id: 'chart:flow-sustained', at: 23 }],
      ['delta', { t: 'This is how fast it runs.' }],
      ['done', { sig: 'x' }],
    ]),
  }));
  await type(page, 'What is Flow?');
  const scene = page.locator('.term-block').last().locator('.scene');
  await expect(scene.locator('.scene-item[data-id="chart:flow-sustained"]')).toBeVisible();
  // the item that left is gone at once, not fading out; nothing carries the entrance glow
  await expect(scene.locator('.scene-item')).toHaveCount(1);
  await expect(scene.locator('.scene-leave, .scene-enter')).toHaveCount(0);
});
