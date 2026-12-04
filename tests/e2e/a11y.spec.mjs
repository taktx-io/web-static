// Accessibility and print (brief §8 item 10): axe-core WCAG 2.2 A/AA checks with the CRT effects on,
// with and without JavaScript and in the terminal's dynamic states; reflow at 320 px; 200% zoom;
// keyboard and focus; print styles.
import { createRequire } from 'node:module';
import { test, expect } from './fixtures.mjs';

const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const PAGES = ['/', '/en/', '/en/products/flow/', '/en/portfolio/', '/en/help/', '/en/privacy/', '/en/expertise/', '/en/contact/', '/en/about/', '/en/insights/'];
const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };

async function axe(page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
    .violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`));
}
/** Serve the pages without any script: the no-JavaScript rendering, but axe can still be injected. */
async function withoutScripts(context) {
  await context.route('**/*', async (route) => {
    try {
      const res = await route.fetch();
      if (!(res.headers()['content-type'] ?? '').includes('text/html')) return await route.fulfill({ response: res });
      return await route.fulfill({ response: res, body: (await res.text()).replace(/<script[\s\S]*?<\/script>/g, '') });
    } catch { /* the page navigated on and this request was cancelled */ }
  });
}

test.describe('axe (desktop)', () => {
  // axe is injected as an inline script; the production CSP (rightly) blocks that, so the checker,
  // and only the checker, runs with CSP bypassed.
  test.use({ bypassCSP: true });
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'desktop', 'once is enough'); });

  test('pages with JavaScript and effects on have no WCAG violations', async ({ page }) => {
    for (const url of PAGES) {
      await page.goto(url);
      await page.waitForFunction(() => document.documentElement.classList.contains('crt'));
      expect(await axe(page), url).toEqual([]);
    }
  });

  test('pages without JavaScript have no WCAG violations', async ({ page, context }) => {
    await withoutScripts(context);
    for (const url of [...PAGES, '/404.html']) {
      await page.goto(url);
      expect(await page.evaluate(() => document.documentElement.classList.contains('js'))).toBe(false);
      expect(await axe(page), url).toEqual([]);
    }
  });

  test('dynamic states: command output, an assistant answer, the pager and the image viewer', async ({ page }) => {
    await page.goto('/en/');
    await type(page, 'ls -l products');
    await type(page, 'tree');
    await type(page, 'What is TaktX Flow?');
    await expect(page.locator('.term-block').last().locator('.ai-meta')).toContainText('sources', { timeout: 10_000 });
    expect(await axe(page), 'output').toEqual([]);
    await type(page, 'less about.md');
    await expect(page.locator('.pager')).toBeVisible();
    expect(await axe(page), 'pager').toEqual([]);
    await page.keyboard.press('Escape');
    await type(page, 'view products/flow/instance-monitor.png');
    await expect(page.locator('dialog.viewer')).toBeVisible();
    expect(await axe(page), 'viewer').toEqual([]);
  });
});

test('reflow: at 320 px wide nothing scrolls sideways, with and without JavaScript', async ({ browser }) => {
  for (const js of [true, false]) {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
    if (!js) await withoutScripts(context);
    const page = await context.newPage();
    for (const url of ['/en/', '/en/products/flow/', '/en/portfolio/', '/en/help/']) {
      await page.goto(url);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, `${url} js=${js}`).toBeLessThanOrEqual(0);
    }
    await context.close();
  }
});

test('200% zoom (a 640 × 400 px viewport): the page itself does not scroll; output scrolls; prompt and navigation stay reachable', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 640, height: 400 } });
  const page = await context.newPage();
  await page.goto('/en/products/flow/');
  const m = await page.evaluate(() => ({
    page: document.documentElement.scrollHeight - innerHeight,
    out: document.getElementById('output').scrollHeight - document.getElementById('output').clientHeight,
  }));
  expect(m.page).toBeLessThanOrEqual(1);
  expect(m.out).toBeGreaterThan(0);
  await expect(page.locator('#cmd')).toBeInViewport();
  await expect(page.locator('.side-main a').first()).toBeInViewport();
  await context.close();
});

test('keyboard: skip link first, visible focus, the output region is reachable and scrolls', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'keyboard navigation on desktop');
  await page.goto('/en/portfolio/');
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await expect(page.locator('.skip')).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('#content')).toBeFocused();
  // tab onwards until the output region has focus; every focused element shows a focus indicator
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => {
      const el = document.activeElement; const cs = getComputedStyle(el);
      return { id: el.id, outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0, shadow: cs.boxShadow !== 'none', tag: el.tagName };
    });
    expect(f.outline || f.shadow || f.tag === 'INPUT', `focus visible on ${f.tag}#${f.id}`).toBe(true);
    if (f.id === 'output') break;
  }
  await expect(page.locator('#output')).toBeFocused();
  const before = await page.locator('#output').evaluate((e) => e.scrollTop);
  await page.keyboard.press('PageDown');
  await expect.poll(() => page.locator('#output').evaluate((e) => e.scrollTop)).toBeGreaterThan(before);
});

test('print: paper colours, no terminal chrome, the document and images on the page', async ({ page }) => {
  await page.goto('/en/products/flow/');
  await page.emulateMedia({ media: 'print' });
  for (const sel of ['.sidebar', '.input-area', '.terminal-bar', '.footer', '.executed', '.fx-toggle']) await expect(page.locator(sel).first()).toBeHidden();
  await expect(page.locator('article.page h1')).toBeVisible();
  const c = await page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    h1: getComputedStyle(document.querySelector('.page h1')).color,
    img: getComputedStyle(document.querySelector('.doc-image img')).filter,
  }));
  expect(c.bg).toBe('rgb(255, 255, 255)');
  expect(c.h1).toBe('rgb(11, 21, 14)');
  expect(c.img).toContain('invert');
  const pdf = await page.pdf({ format: 'A4' });
  expect(pdf.length).toBeGreaterThan(10_000);
});
