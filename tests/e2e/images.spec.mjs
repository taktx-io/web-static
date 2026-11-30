// Phase 4: product images in the phosphor renderer, the colour view and `view`.
import { test, expect } from '@playwright/test';

const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };
const composed = (process.env.E2E_DIR ?? '').includes('pages');

test.beforeEach(async ({ page }) => { page.on('pageerror', (e) => { throw e; }); });

test('product pages show the phosphor rendering, pixel-crisp, with the original one click away', async ({ page }) => {
  await page.goto('/en/products/babbl/');
  const img = page.locator('.phosphor-figure img.phosphor').first();
  await expect(img).toBeVisible();
  expect(await img.getAttribute('src')).toMatch(/^\/assets\/phosphor\/babbl-[0-9a-f]{10}\.png$/);
  expect(await img.evaluate((el) => el.naturalWidth)).toBe(360);
  expect(await img.evaluate((el) => getComputedStyle(el).imageRendering)).toMatch(/pixelated|crisp-edges/);
  await expect(img).toHaveAttribute('alt', /Concept image: four Babbl devices/);
  await expect(page.locator('.phosphor-figure figcaption')).toContainText('Concept image, not a photo');
  await expect(page.locator('.phosphor-link').first()).toHaveAttribute('href', '/assets/images/babbl.jpg');
});

test('clicking an image runs view --color and opens an accessible viewer', async ({ page }) => {
  await page.goto('/en/products/goesb/');
  await page.waitForFunction(() => document.documentElement.classList.contains('crt'));
  await page.locator('.phosphor-link').first().click();
  const dialog = page.locator('dialog.viewer');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((d) => d.open && d.matches(':modal'))).toBe(true);
  await expect(dialog.locator('img')).toHaveAttribute('src', '/assets/images/goesb.jpg');
  await expect(dialog.locator('figcaption')).toContainText('GOESB leaderboard');
  await expect(dialog.locator('.viewer-mode')).toHaveAttribute('aria-pressed', 'true');
  await dialog.locator('.viewer-mode').click();
  await expect(dialog.locator('.viewer-mode')).toHaveAttribute('aria-pressed', 'false');
  await expect(dialog.locator('img')).toHaveAttribute('src', /\/assets\/phosphor\/goesb-/);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.term-block').last()).toContainText('view ~/products/goesb/goesb.jpg --color');
  await expect(page).toHaveURL('/en/products/goesb/');
});

test('view, ls, find and tree treat images as files', async ({ page }) => {
  await page.goto('/en/');
  await page.waitForFunction(() => document.documentElement.classList.contains('js'));
  await type(page, 'ls products/flow');
  await expect(page.locator('.term-block').last()).toContainText('instance-monitor.png');
  await type(page, 'cat products/flow/instance-monitor.png');
  await expect(page.locator('.term-block').last()).toContainText('is an image; use view');
  await type(page, 'find -name "*.jpg"');
  await expect(page.locator('.term-block').last()).toContainText('~/products/vroemmm/vroemmm-app.jpg');
  await page.locator('.term-block').last().locator('a', { hasText: 'vroemmm-app.jpg' }).click();
  await expect(page.locator('dialog.viewer img')).toHaveAttribute('src', /\/assets\/phosphor\/vroemmm-app-/);
  await page.locator('dialog.viewer .viewer-close').click();
  await expect(page.locator('dialog.viewer')).toHaveCount(0);
  await expect(page.locator('#cmd')).toBeVisible();
});

test('without JavaScript the image links straight to the original file', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto('/products/terra-formata/');
  await expect(page.locator('.phosphor-figure img')).toBeVisible();
  const res = await page.request.get(await page.locator('.phosphor-link').getAttribute('href'));
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/jpeg');
  await ctx.close();
});

test('Flow screenshots: original colour files come from the untouched Flow site', async ({ page }) => {
  test.skip(!composed, 'the /flow/ originals exist only in the composed dist/pages');
  await page.goto('/en/products/flow/');
  const hrefs = await page.locator('.phosphor-link').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs.length).toBe(3);
  for (const h of hrefs) {
    expect(h).toMatch(/^\/flow\/assets\/images\/screenshots\//);
    expect((await page.request.get(h)).status()).toBe(200);
  }
});
