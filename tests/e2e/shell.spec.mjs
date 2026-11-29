import { test, expect } from '@playwright/test';

const isMobile = (testInfo) => testInfo.project.name === 'mobile';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

test('home shows the positioning, not a CV', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('AI-native engineering. Architecture first.');
  await expect(page.locator('.lead')).toContainText('TaktX ontwerpt en realiseert complexe softwaresystemen');
  await expect(page.locator('.routes a')).toHaveCount(2);
  await expect(page.locator('body')).not.toContainText('1995');
});

test('the outer page does not scroll; only the output does', async ({ page }) => {
  await page.goto('/expertise/agentic-ai-engineering/');
  const doc = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight }));
  expect(doc.sh).toBeLessThanOrEqual(doc.ch);
  const out = page.locator('#output');
  const scrollable = await out.evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(scrollable).toBe(true);
  await expect(page.locator('#cmd')).toBeInViewport();
  await out.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(page.locator('#cmd')).toBeInViewport();
  await expect(page.locator('.top .wordmark')).toBeInViewport();
});

test('clicking through every navigation entry works and marks the current location', async ({ page }) => {
  await page.goto('/');
  const hrefs = await page.locator('.side-main a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs).toEqual(['/', '/expertise/', '/engineering/', '/products/', '/insights/', '/about/', '/cv/', '/contact/']);
  for (const href of hrefs) {
    await page.goto('/');
    await page.locator(`.side-main a[href="${href}"]`).click();
    await expect(page).toHaveURL(href);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator(`.side-main a[href="${href}"]`)).toHaveAttribute('aria-current', 'page');
  }
});

test('directory listing links open the documents', async ({ page }) => {
  await page.goto('/en/products/');
  await page.locator('.file', { hasText: 'goesb/' }).click();
  await expect(page).toHaveURL('/en/products/goesb/');
  await expect(page.locator('h1')).toHaveText('GOESB');
  await expect(page.locator('.side-main a[href="/en/products/"]')).toHaveAttribute('aria-current', 'location');
});

test('language switch keeps the document', async ({ page }) => {
  await page.goto('/expertise/technical-advisory/');
  await page.locator('[data-lang-switch]').click();
  await expect(page).toHaveURL('/en/expertise/technical-advisory/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.locator('[data-lang-switch]').click();
  await expect(page).toHaveURL('/expertise/technical-advisory/');
});

test('metadata: canonical, alternates and Open Graph', async ({ page }) => {
  await page.goto('/en/products/flow/');
  await expect(page).toHaveTitle('TaktX Flow — TaktX');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://taktx.io/en/products/flow/');
  await expect(page.locator('link[hreflang=nl]')).toHaveAttribute('href', 'https://taktx.io/products/flow/');
  await expect(page.locator('link[hreflang=x-default]')).toHaveAttribute('href', 'https://taktx.io/products/flow/');
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', 'https://taktx.io/en/products/flow/');
});

test('the prompt navigates for basic commands and refuses the rest', async ({ page }) => {
  await page.goto('/');
  const input = page.locator('#cmd');
  await input.fill('ls products');
  await input.press('Enter');
  await expect(page).toHaveURL('/products/');
  await expect(page.locator('#prompt-label')).toHaveText('visitor@taktx:~/products$');
  await input.fill('cd flow');
  await input.press('Enter');
  await expect(page).toHaveURL('/products/flow/');
  await input.fill('cat ../../about.md');
  await page.locator('.run').click();
  await expect(page).toHaveURL('/about/');
  await input.fill('git status');
  await input.press('Enter');
  await expect(page.locator('#status')).toHaveClass(/error/);
  await expect(page.locator('#status')).toContainText('git');
  await expect(page).toHaveURL('/about/');
});

test('deep links load directly', async ({ page }) => {
  const res = await page.goto('/en/expertise/ai-native-development/');
  expect(res.status()).toBe(200);
  await expect(page.locator('h1')).toHaveText('AI-native Software Development');
  const missing = await page.goto('/does-not-exist/');
  expect(missing.status()).toBe(404);
  await expect(page.locator('h1')).toContainText('bestaat niet');
});

test('mobile: navigation scrolls sideways, prompt stays on screen', async ({ page }, testInfo) => {
  test.skip(!isMobile(testInfo), 'mobile only');
  await page.goto('/cv/');
  const nav = page.locator('.side-main');
  expect(await nav.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(page.locator('.side-main a[aria-current]')).toBeInViewport();
  await expect(page.locator('#cmd')).toBeInViewport();
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(pageWidth).toBeLessThanOrEqual(page.viewportSize().width);
});

test('old URLs redirect to /flow/', async ({ page }) => {
  await page.goto('/pricing');
  await page.waitForURL(/\/flow\//);
  expect(new URL(page.url()).pathname).toBe('/flow/');
  await page.goto('/documentation/getting-started');
  // Composed site: Angular restores the path. Site-only build: one bounce to /flow/?p=… and a 404.
  await page.waitForURL((u) => u.pathname === '/flow/documentation/getting-started'
    || (u.pathname === '/flow/' && u.searchParams.get('p') === '/flow/documentation/getting-started'));
});
