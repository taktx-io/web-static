import { test, expect } from '@playwright/test';

test.use({ javaScriptEnabled: false });

test('without JavaScript every document reads as a normal page with links', async ({ page }) => {
  await page.goto('/en/');
  await expect(page.locator('h1')).toHaveText('AI-native engineering. Architecture first.');
  await expect(page.locator('.input-area')).toBeHidden();
  const scrolls = await page.evaluate(() => getComputedStyle(document.documentElement).overflow);
  expect(scrolls).not.toBe('hidden');
  await page.locator('.side-main a[href="/en/products/"]').click();
  await expect(page).toHaveURL('/en/products/');
  await page.locator('.file', { hasText: 'vroemmm/' }).click();
  await expect(page.locator('h1')).toHaveText('vroemmm');
  await expect(page.locator('img[alt^="vroemmm screenshot"]')).toBeVisible();
  await page.locator('a.command-tile').count();
  await page.goto('/');
  await page.locator('a.command-tile', { hasText: 'cat engineering.md' }).click();
  await expect(page).toHaveURL('/engineering/');
});
