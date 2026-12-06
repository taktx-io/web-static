import { test, expect } from './fixtures.mjs';

const isMobile = (testInfo) => testInfo.project.name === 'mobile';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
});

test('home shows the positioning, not a CV', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('Different tools. Same curiosity.');
  await expect(page.locator('.lead')).toContainText('onafhankelijke engineeringstudio');
  await expect(page.locator('.ctas a.cta')).toHaveCount(3);
  await expect(page.locator('body')).not.toContainText('1995');
});

test('the three home actions are visible in the first screen and run the same commands as the CLI', async ({ page }, info) => {
  await page.goto('/en/');
  const ctas = page.locator('.page .ctas a.cta');
  await expect(ctas).toHaveCount(3);
  expect(await ctas.evaluateAll((as) => as.map((a) => a.dataset.cmd))).toEqual(['ls products', 'ls expertise', 'contact']);
  for (let i = 0; i < 3; i++) await expect(ctas.nth(i)).toBeInViewport();
  await expect(page.locator('.page .cta.primary')).toHaveText(/Let's talk/);
  await ctas.nth(0).click();
  await expect(page.locator('.term-block').last()).toContainText('ls products');
  await expect(page.locator('.term-block').last()).toContainText('flow/');
  // on the podium the listing took the stage; Previous brings the home page back
  await page.locator('.stage-back').click();
  await page.locator('.page .cta.primary').click();
  await expect(page).toHaveURL('/en/contact/');
  await expect(page.locator('.output h1')).toBeVisible();
});

test('the home page on the stage is calm; Explore shows all of it', async ({ page }) => {
  await page.goto('/en/');
  const home = page.locator('.page.home');
  await expect(home.locator('.lead')).toBeVisible();
  await expect(home.locator('.lead + p')).toBeHidden();
  await expect(home.locator('blockquote')).toBeHidden();
  await expect(home.locator('.ask-example:visible')).toHaveCount(3);
  await expect(home.locator('.ask-example:visible').last()).toHaveClass(/ask-match/);
  await page.locator('.modes .mode').nth(1).click();
  await expect(home.locator('.lead + p')).toBeVisible();
  await expect(home.locator('blockquote')).toContainText('TaktX Flow');
  await expect(home.locator('.ask-example:visible')).toHaveCount(5);
});

test('the prompt invites questions and help; example questions are one click', async ({ page }) => {
  await page.goto('/en/');
  await expect(page.locator('#cmd')).toHaveAttribute('placeholder', 'Command or question… (help)');
  await expect(page.locator('.ask-example')).toHaveCount(5);
  await page.locator('.ask-example.ask-match').click();
  await expect(page.locator('.match-text')).toBeVisible();
});

test('decluttered: one prompt row, one-line menu, no shortcuts box or frame hint', async ({ page }, info) => {
  await page.goto('/en/products/');
  await expect(page.locator('.side-section, .terminal-bar .hint, .sidebar > .side-head')).toHaveCount(0);
  if (!isMobile(info)) {
    await expect(page.locator('.side-link[aria-current="page"] small')).toBeVisible();
    await expect(page.locator('.side-link:not([aria-current]) small').first()).toBeHidden();
    await expect(page.locator('.shellprompt .run')).toBeHidden(); // Enter only on touch screens
  } else {
    await expect(page.locator('.shellprompt .run')).toBeVisible();
  }
  const hint = page.locator('.prompt-hint .keyhint');
  await expect(hint).toBeHidden();
  await page.locator('#cmd').fill('pwd'); await page.locator('#cmd').press('Enter');
  await page.locator('#cmd').focus();
  if (!isMobile(info)) await expect(hint).toBeVisible(); // history to go through, and typing
});

test('content pages end with contextual next steps', async ({ page }) => {
  await page.goto('/en/expertise/agentic-ai-engineering/');
  const next = page.locator('.page .next-steps a.cta');
  await expect(next.first()).toBeAttached();
  const cmds = await next.evaluateAll((as) => as.map((a) => a.dataset.cmd));
  expect(cmds).toContain('contact');
  await page.goto('/en/portfolio/rabobank/');
  await expect(page.locator('.page .next-steps a.cta')).not.toHaveCount(0);
});

test('the CRT toggle shows its state', async ({ page }) => {
  await page.goto('/en/');
  const fx = page.locator('.fx-toggle');
  await expect(fx).toHaveAttribute('aria-pressed', 'true');
  await expect(fx).toHaveText(/on/);
  await fx.click();
  await expect(fx).toHaveAttribute('aria-pressed', 'false');
  await expect(fx).toHaveText(/off/);
  await fx.click();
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
  await page.locator('.mode[data-mode="explore"]').click(); // the menu is part of Explore; the choice is kept in this tab
  const hrefs = await page.locator('.side-main a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs).toEqual(['/', '/expertise/', '/engineering/', '/products/', '/insights/', '/about/', '/portfolio/', '/contact/']);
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
  await page.goto('/portfolio/');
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
