// The Shatter easter egg: hidden `play` command, loaded on demand, Esc returns to the terminal.
import { test, expect } from './fixtures.mjs';

const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };

test.beforeEach(async ({ page }) => { await page.goto('/en/'); });

test('play loads the game only when asked, runs it over the terminal and prints the score after Esc', async ({ page }) => {
  const chunks = [];
  page.on('request', (r) => { if (r.url().includes('/assets/chunks/')) chunks.push(r.url()); });
  await page.waitForTimeout(300);
  expect(chunks).toHaveLength(0);
  await type(page, 'play');
  const game = page.locator('.screen .game');
  await expect(game).toBeVisible();
  expect(chunks.length).toBe(1);
  await expect(game.locator('canvas')).toHaveAttribute('aria-label', /Shatter/);
  // Start, fly and fire for a moment; keys go to the game, not to the prompt.
  await page.keyboard.press(' ');
  await page.keyboard.down('ArrowUp'); await page.keyboard.press(' '); await page.waitForTimeout(400); await page.keyboard.up('ArrowUp');
  await expect(page.locator('#cmd')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(game).toHaveCount(0);
  await expect(page.locator('.term-block').last()).toContainText('shatter: score');
  await expect(page.locator('#cmd')).toBeFocused();
});

test('play and games are hidden from help and completion, games points to play', async ({ page }) => {
  await type(page, 'help | grep play');
  await expect(page.locator('.term-block').last()).not.toContainText('play [shatter]');
  await type(page, 'games');
  await expect(page.locator('.term-block').last()).toContainText('play shatter');
  await type(page, 'play pong');
  await expect(page.locator('.term-block').last()).toContainText('no game called');
});

test('with reduced motion the game does not start', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/en/');
  await page.waitForFunction(() => document.documentElement.classList.contains('crt'));
  await type(page, 'play');
  await expect(page.locator('.term-block').last()).toContainText('needs motion');
  await expect(page.locator('.game')).toHaveCount(0);
  await ctx.close();
});

test('touch devices get on-screen controls', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'touch only');
  await type(page, 'play');
  await expect(page.locator('.game-pad button')).toHaveCount(6);
  await page.locator('.game canvas').tap();
  await page.locator('.game-pad [data-k="fire"]').tap();
  await page.locator('.game-pad [data-k="quit"]').tap();
  await expect(page.locator('.game')).toHaveCount(0);
});
