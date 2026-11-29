// Runs only against the composed site (E2E_DIR=dist/pages after `npm run build`):
// the Angular TaktX Flow site under /flow/ must keep working.
import { test, expect } from '@playwright/test';

test.skip(!(process.env.E2E_DIR ?? '').includes('pages'), 'needs the composed dist/pages');

test('/flow/ serves the Angular product site', async ({ page }) => {
  const res = await page.goto('/flow/');
  expect(res.status()).toBe(200);
  await expect(page.locator('app-root')).toBeAttached();
  await expect(page.locator('body')).toContainText(/Flow/, { timeout: 10000 });
});

test('a /flow/ deep link survives the 404 fallback', async ({ page }) => {
  await page.goto('/flow/documentation');
  await page.waitForURL(/\/flow\/documentation/, { timeout: 10000 });
  await expect(page.locator('body')).toContainText(/Documentation|Documentatie/i, { timeout: 10000 });
});

test('old engine URLs land on the Flow site', async ({ page }) => {
  await page.goto('/features');
  await page.waitForURL(/\/flow\/features/, { timeout: 10000 });
  await page.goto('/pricing');
  await page.waitForURL((u) => u.pathname === '/flow/' && !u.search.includes('p='), { timeout: 10000 });
});

test('/about and /contact are now company pages', async ({ page }) => {
  await page.goto('/about');
  await expect(page).toHaveURL('/about/');
  await expect(page.locator('h1')).toHaveText('Over TaktX');
  await page.goto('/contact');
  await expect(page.locator('h1')).toHaveText('Contact');
});
