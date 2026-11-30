// The Shatter easter egg: hidden `play` command, loaded on demand, Esc returns to the terminal.
import { test, expect } from './fixtures.mjs';

const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };

test.beforeEach(async ({ page }) => { await page.goto('/en/'); });

test('play loads the game only when asked, runs it over the terminal and prints the score after Esc', async ({ page }) => {
  const chunks = [];
  page.on('request', (r) => { if (r.url().includes('/assets/chunks/')) chunks.push(r.url()); });
  await page.waitForTimeout(300);
  expect(chunks).toHaveLength(0);
  await type(page, 'play shatter');
  const game = page.locator('.screen .game');
  await expect(game).toBeVisible();
  expect(chunks.length).toBeGreaterThan(0);
  expect(chunks.some((u) => /\/shatter-/.test(u))).toBe(true);
  expect(chunks.some((u) => /\/touchdown-/.test(u))).toBe(false);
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

test('play and games are listed in help, with a man page, and both list the games', async ({ page }) => {
  await type(page, 'help | grep play');
  await expect(page.locator('.term-block').last()).toContainText('play <game>');
  await type(page, 'man play');
  await expect(page.locator('.term-block').last()).toContainText('touchdown');
  for (const cmd of ['games', 'play']) {
    await type(page, cmd);
    await expect(page.locator('.term-block').last()).toContainText('play shatter');
    await expect(page.locator('.term-block').last()).toContainText('play touchdown');
  }
  await type(page, 'play pong');
  await expect(page.locator('.term-block').last()).toContainText('no game called');
});

test('with reduced motion the game does not start', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/en/');
  await page.waitForFunction(() => document.documentElement.classList.contains('crt'));
  await type(page, 'play touchdown');
  await expect(page.locator('.term-block').last()).toContainText('need motion');
  await expect(page.locator('.game')).toHaveCount(0);
  await ctx.close();
});

test('touch devices get on-screen controls', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'touch only');
  await type(page, 'play shatter');
  await expect(page.locator('.game-pad button')).toHaveCount(7);
  await page.locator('.game canvas').tap();
  await page.locator('.game-pad [data-k="fire"]').tap();
  await page.locator('.game-pad [data-k="quit"]').tap();
  await expect(page.locator('.game')).toHaveCount(0);
});

test('touchdown: lander game with its own instruments, score printed after Esc', async ({ page }) => {
  await type(page, 'play touchdown');
  const game = page.locator('.screen .game');
  await expect(game).toBeVisible();
  await expect(game.locator('canvas')).toHaveAttribute('aria-label', /Touchdown/);
  await page.keyboard.press(' ');
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(500); await page.keyboard.up('ArrowUp');
  await page.keyboard.press('Escape');
  await expect(game).toHaveCount(0);
  await expect(page.locator('.term-block').last()).toContainText('touchdown: score');
});

test('sound: M toggles it and the choice is kept; nothing is fetched for it', async ({ page }) => {
  const audio = [];
  page.on('request', (r) => { if (/\.(mp3|ogg|wav|m4a)$/.test(r.url())) audio.push(r.url()); });
  await type(page, 'play shatter');
  await expect(page.locator('.game')).toBeVisible();
  await page.keyboard.press('m');
  expect(await page.evaluate(() => localStorage.getItem('taktx.sound'))).toBe('off');
  await page.keyboard.press('m');
  expect(await page.evaluate(() => localStorage.getItem('taktx.sound'))).toBe('on');
  await page.keyboard.press(' ');
  await page.keyboard.press(' ');
  await page.keyboard.press('Escape');
  expect(audio).toHaveLength(0);
});

test('a small games hint sits outside the frame and runs games', async ({ page }, info) => {
  const hint = page.locator('.footer .games-hint');
  if (info.project.name === 'mobile') { await expect(hint).toBeHidden(); return; }
  await expect(hint).toBeVisible();
  await hint.click();
  await expect(page.locator('.term-block').last()).toContainText('play touchdown');
});
