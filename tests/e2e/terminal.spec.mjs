// Phase 2: the terminal engine in the browser.
import { test, expect } from './fixtures.mjs';

const type = async (page, cmd) => {
  await page.locator('#cmd').fill(cmd);
  await page.locator('#cmd').press('Enter');
};
const lastBlock = (page) => page.locator('.term-block').last();

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/en/');
  await page.waitForFunction(() => document.documentElement.classList.contains('js'));
});

test('cd and cat open documents, change the prompt and the URL', async ({ page }) => {
  await type(page, 'cd products');
  await expect(page).toHaveURL('/en/products/');
  await expect(page.locator('#prompt-label')).toHaveText('visitor@taktx:~/products$');
  await expect(page.locator('.output h1')).toHaveText('Product studio');
  await type(page, 'cat flow/README.md');
  await expect(page).toHaveURL('/en/products/flow/');
  await expect(page.locator('.output .executed .cmd')).toHaveText('cat flow/README.md');
  await expect(page.locator('.output h1')).toHaveText('TaktX Flow');
  await expect(page).toHaveTitle('TaktX Flow — TaktX');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://taktx.io/en/products/flow/');
  await expect(page.locator('[data-lang-switch]')).toHaveAttribute('href', '/products/flow/');
});

test('text commands print output with clickable paths', async ({ page }) => {
  await type(page, 'ls -l products');
  await expect(lastBlock(page)).toContainText('flow/');
  await expect(lastBlock(page)).toContainText('TaktX Flow');
  await type(page, 'grep -i kafka');
  await expect(lastBlock(page)).toContainText('expertise/software-architecture.md:');
  await lastBlock(page).locator('a', { hasText: 'products/flow/README.md' }).first().click();
  await expect(page).toHaveURL('/en/products/flow/');
});

test('pipes, errors and refused shell syntax', async ({ page }) => {
  await type(page, 'ls products | grep a | wc -l');
  await expect(lastBlock(page).locator('.term-out')).toHaveText(/^\s*2\s*$/);
  await type(page, 'git status');
  await expect(lastBlock(page)).toContainText('git: command not found');
  await expect(page.locator('#status')).toHaveClass(/error/);
  await type(page, 'cat about.md > /tmp/x');
  await expect(lastBlock(page)).toContainText('Not supported');
  await type(page, 'cd nowhere');
  await expect(lastBlock(page)).toContainText('no such file or directory');
  await expect(page).toHaveURL('/en/');
});

test('clicking a link runs the same command as typing it', async ({ page }) => {
  await page.locator('.mode[data-mode="explore"]').click(); // the menu is part of Explore
  await page.locator('.side-main a[href="/en/about/"]').click();
  await expect(page).toHaveURL('/en/about/');
  await expect(page.locator('.output .executed .cmd')).toHaveText('cat about.md');
  await page.locator('.side-main a[href="/en/products/"]').click();
  await expect(page.locator('.output .executed .cmd')).toHaveText('cd ~/products');
  await expect(page.locator('#prompt-label')).toHaveText('visitor@taktx:~/products$');
  await page.locator('.top-contact').click();
  await expect(page).toHaveURL('/en/contact/');
  await type(page, 'whoami');
  await expect(page.locator('.output')).toContainText('you are browsing this site as a guest');
  await type(page, 'history');
  await expect(lastBlock(page)).toContainText('cat about.md');
  await expect(lastBlock(page)).toContainText('cd ~/products');
  await expect(lastBlock(page)).toContainText('contact');
  await expect(lastBlock(page)).toContainText('whoami');
});

test('modified clicks are left to the browser (new tab)', async ({ page }) => {
  const prevented = await page.evaluate(() => {
    const a = document.querySelector('.side-main a[href="/en/about/"]');
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    a.addEventListener('click', (e) => e.preventDefault(), { once: true }); // stop the real navigation in the test
    document.addEventListener('click', () => {}, { once: true });
    return !a.dispatchEvent(ev) && window.location.pathname === '/en/';
  });
  expect(prevented).toBe(true);
  await expect(page).toHaveURL('/en/');
});

test('back and forward restore documents; reload keeps the deep link', async ({ page }) => {
  await type(page, 'cd expertise');
  await type(page, 'cat technical-advisory.md');
  await expect(page.locator('.output h1')).toHaveText('Technical Advisory');
  await page.goBack();
  await expect(page).toHaveURL('/en/expertise/');
  await expect(page.locator('.output h1')).toHaveText('Expertise');
  await page.goBack();
  await expect(page).toHaveURL('/en/');
  await expect(page.locator('.output h1')).toContainText('Same curiosity');
  await page.goForward();
  await expect(page.locator('.output h1')).toHaveText('Expertise');
  await page.reload();
  await expect(page.locator('h1')).toHaveText('Expertise');
  await expect(page.locator('#prompt-label')).toHaveText('visitor@taktx:~/expertise$');
});

test('history with arrow keys', async ({ page }) => {
  await type(page, 'pwd');
  await type(page, 'ls');
  const input = page.locator('#cmd');
  await input.fill('draft');
  await input.press('ArrowUp');
  await expect(input).toHaveValue('ls');
  await input.press('ArrowUp');
  await expect(input).toHaveValue('pwd');
  await input.press('ArrowDown');
  await input.press('ArrowDown');
  await expect(input).toHaveValue('draft');
});

test('tab completion completes and lists options; Tab on an empty prompt moves focus', async ({ page }) => {
  const input = page.locator('#cmd');
  await input.fill('cd prod');
  await input.press('Tab');
  await expect(input).toHaveValue('cd products/');
  await input.fill('cat expertise/a');
  await input.press('Tab');
  await expect(input).toHaveValue('cat expertise/a');
  await expect(page.locator('#status')).toContainText('agentic-ai-engineering.md');
  await input.fill('');
  await input.press('Tab');
  await expect(input).not.toBeFocused();
});

test('less opens a pager that q and Escape close', async ({ page }) => {
  await type(page, 'cat about.md');
  await type(page, 'less engineering.md');
  await expect(page.locator('.pager h1')).toHaveText('Engineering in practice');
  await expect(page.locator('.pager-bar')).toBeVisible();
  await expect(page.locator('.pager')).toBeFocused();
  await page.keyboard.press('q');
  await expect(page.locator('.pager')).toHaveCount(0);
  await expect(page.locator('.output h1')).toHaveText('About TaktX');
  await expect(page.locator('#cmd')).toBeFocused();
  await type(page, 'less contact.md');
  await expect(page.locator('.pager h1')).toHaveText('Contact');
  await page.keyboard.press('Escape');
  await expect(page.locator('.pager')).toHaveCount(0);
  await expect(page).toHaveURL('/en/about/');
});

test('clear empties the screen; help and man work', async ({ page }) => {
  await type(page, 'clear');
  await expect(page.locator('#output')).toBeEmpty();
  await type(page, 'man grep');
  await expect(lastBlock(page)).toContainText('SYNOPSIS');
  await expect(lastBlock(page)).toContainText('grep [-i] <term> [path]');
  await type(page, 'help');
  await expect(page).toHaveURL('/en/help/');
  await expect(page.locator('.commands-table')).toContainText('find [path] -name <pattern>');
  await page.locator('.commands-table a', { hasText: 'tree [path]' }).click();
  await expect(lastBlock(page)).toContainText('NAME');
});

test('commands never call a server (questions are covered in assistant.spec.mjs)', async ({ page }) => {
  const requests = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  for (const cmd of ['ls', 'grep -i bpmn', 'cat about.md | wc -l', 'git status', 'man ls', 'history']) await type(page, cmd);
  await expect(lastBlock(page)).toContainText('history');
  // The only API request a page makes on its own: what voice the server offers (a GET, no visitor data).
  expect(requests.filter((p) => p.startsWith('/api') && p !== '/api/assistant/voice')).toEqual([]);
});

test('Dutch site answers in Dutch', async ({ page }) => {
  await page.goto('/');
  await type(page, 'git status');
  await expect(lastBlock(page)).toContainText('opdracht niet gevonden');
});

test('typing works without clicking the prompt first', async ({ page }) => {
  await page.goto('/en/about/');
  await page.locator('h1').first().click();            // focus somewhere in the document
  await page.keyboard.type('ls products');
  await expect(page.locator('#cmd')).toBeFocused();
  await expect(page.locator('#cmd')).toHaveValue('ls products');
  await page.keyboard.press('Backspace');
  await expect(page.locator('#cmd')).toHaveValue('ls product');
  await page.keyboard.type('s');
  await page.keyboard.press('Enter');
  await expect(page.locator('.term-block').last()).toContainText('flow/');
  // Enter on a focused link still follows the link.
  await page.locator('.side-main a[data-vpath="contact.md"]').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/en/contact/');
});
