// Phase 3: the CRT renderer. Effects are a presentation layer: switchable, bounded, never in the way.
import { test, expect } from './fixtures.mjs';

const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };
const htmlClass = (page) => page.evaluate(() => document.documentElement.className);

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto('/en/');
  await page.waitForFunction(() => document.documentElement.classList.contains('crt'));
});

test('scanlines are fine horizontal lines only; text is not blurred', async ({ page }) => {
  const bg = await page.locator('.screen').evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(bg).toContain('repeating-linear-gradient');
  expect(bg).not.toMatch(/to right|90deg/);
  const overlay = await page.locator('.screen').evaluate((el) => getComputedStyle(el, '::after'));
  expect(overlay.pointerEvents).toBe('none');
  const filter = await page.locator('.output p').first().evaluate((el) => getComputedStyle(el).filter);
  expect(filter).toBe('none');
});

test('block cursor follows the caret, blinks without focus, yields to selections', async ({ page }) => {
  const input = page.locator('#cmd');
  const caret = page.locator('.phosphor-caret');
  await input.click();
  await input.pressSequentially('cat about');
  const x1 = await caret.evaluate((el) => el.getBoundingClientRect().left);
  await input.press('ArrowLeft');
  await input.press('ArrowLeft');
  const x2 = await caret.evaluate((el) => el.getBoundingClientRect().left);
  expect(x2).toBeLessThan(x1);
  await input.press('End');
  expect(await caret.evaluate((el) => el.getBoundingClientRect().left)).toBeCloseTo(x1, 0);
  expect(await input.evaluate((el) => getComputedStyle(el).caretColor)).toBe('rgba(0, 0, 0, 0)');
  await page.locator('.output h1').click();
  await expect(input).not.toBeFocused();
  expect(await caret.evaluate((el) => getComputedStyle(el).animationName)).toBe('caret-persistence');
  await input.click();
  await input.press('Shift+Home');
  await expect(caret).toBeHidden();
  expect(await page.locator('.prompt-phosphor').getAttribute('aria-hidden')).toBe('true');
});

test('typed and erased characters glow briefly, then the overlay is clean', async ({ page }) => {
  const input = page.locator('#cmd');
  await input.click();
  await input.pressSequentially('ls');
  await expect(page.locator('.prompt-glow.typed').first()).toBeAttached();
  await input.press('Backspace');
  await expect(page.locator('.prompt-glow.erased')).toBeAttached();
  await page.waitForTimeout(800);
  await expect(page.locator('.prompt-glow')).toHaveCount(0);
});

test('screen change leaves a bounded, inert afterglow that disappears', async ({ page }) => {
  await type(page, 'cat about.md');
  const layer = page.locator('.afterimage').first();
  await expect(layer).toBeAttached();
  expect(await layer.getAttribute('aria-hidden')).toBe('true');
  expect(await layer.evaluate((el) => el.inert)).toBe(true);
  expect(await layer.locator('a, button, input, img, [id], [tabindex]').count()).toBe(0);
  expect(await layer.evaluate((el) => el.children.length)).toBeLessThanOrEqual(160);
  // The real content underneath stays clickable and selectable.
  const hit = await page.evaluate(() => {
    const h = document.querySelector('.output article h1').getBoundingClientRect();
    const el = document.elementFromPoint(h.left + 10, h.top + h.height / 2);
    return el?.closest('article') ? 'article' : `${el?.tagName}.${el?.className}`;
  });
  expect(hit).toBe('article');
  await page.waitForTimeout(900);
  await expect(page.locator('.afterimage')).toHaveCount(0);
});

test('scrolling leaves at most three trail layers, cleaned up afterwards', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'wheel scrolling on desktop');
  await type(page, 'cat engineering.md');
  await page.waitForTimeout(800);
  await page.locator('#output').hover();
  let max = 0;
  for (let i = 0; i < 10; i++) {
    await page.mouse.wheel(0, 90);
    await page.waitForTimeout(25);
    max = Math.max(max, await page.locator('.afterimage').count());
  }
  expect(max).toBeGreaterThan(0);
  expect(max).toBeLessThanOrEqual(3);
  await page.waitForTimeout(900);
  await expect(page.locator('.afterimage')).toHaveCount(0);
});

test('the afterglow lies on the text it copies: figure labels included, nothing folded away', async ({ page }) => {
  // A frozen trail drawn without scrolling must cover the real text exactly. Regression: the data table
  // in a closed <details> glowed over the next heading, and the diagram's SVG labels did not glow at all.
  await page.goto('/products/flow/architecture/');
  await page.waitForFunction(() => document.documentElement.classList.contains('crt'));
  await page.locator('#output').evaluate((o) => o.scrollTo({ top: 300, behavior: 'instant' }));
  await page.waitForTimeout(300);
  const r = await page.evaluate(async () => {
    const o = document.querySelector('#output');
    document.querySelectorAll('.afterimage').forEach((l) => l.parentNode.removeChild(l));
    o.dispatchEvent(new Event('wheel'));
    await new Promise((res) => setTimeout(res, 80));
    o.dispatchEvent(new Event('scroll'));
    const layer = [...document.querySelectorAll('.afterimage')].at(-1);
    layer.style.animation = 'none';
    const firstRect = (node) => { const g = document.createRange(); g.selectNodeContents(node); return [...g.getClientRects()].find((x) => x.width); };
    const real = [];
    const w = document.createTreeWalker(o, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const t = n.data.replace(/\s+/g, ' ').trim(); const q = t && firstRect(n);
      if (q && n.parentElement.checkVisibility({ visibilityProperty: true })) real.push({ t, q });
    }
    const off = [];
    for (const d of layer.children) {
      const t = d.textContent.replace(/\s+/g, ' ').trim(); const q = firstRect(d.firstChild);
      if (!q) continue;
      const ok = real.some((x) => t.startsWith(x.t.slice(0, 12)) && Math.abs(x.q.left - q.left) < 4 && Math.abs(x.q.top - q.top) < 6);
      if (!ok) off.push(t.slice(0, 40));
    }
    return { off, texts: [...layer.children].map((d) => d.textContent) };
  });
  expect(r.off).toEqual([]);
  expect(r.texts).toContain('KAFKA-CLUSTER');
});

test('mode 80x25 has its afterglow too: scrolling the text screen leaves trails inside it', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'no room for 80x25 on a phone');
  await type(page, 'mode 80x25');
  await type(page, 'cat engineering.md');
  await expect(page.locator('.tty')).toContainText('engineering');
  await page.waitForTimeout(800);
  await page.mouse.move(700, 400);
  let max = 0;
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(30);
    max = Math.max(max, await page.locator('.tty .afterimage').count());
  }
  expect(max).toBeGreaterThan(0);
  expect(max).toBeLessThanOrEqual(3);
  await expect(page.locator('.frame .afterimage')).toHaveCount(0); // nothing drawn on the invisible page
  await page.waitForTimeout(900);
  await expect(page.locator('.afterimage')).toHaveCount(0);
  await type(page, 'mode auto');
});

test('boot screen and power-on run once per session', async ({ page }) => {
  test.setTimeout(60_000);
  await page.evaluate(() => sessionStorage.removeItem('taktx.powered'));
  await page.reload();
  await expect(page.locator('.crt-boot')).toBeVisible();
  await expect(page.locator('.crt-boot')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('.boot-text')).toContainText('Memory test', { timeout: 6000 });
  await expect(page.locator('.crt-boot')).toHaveCount(0, { timeout: 30000 });
  await expect(page.locator('.frame.powering')).toBeAttached();
  await page.waitForTimeout(900);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.classList.contains('crt'));
  await expect(page.locator('.frame.powering')).toHaveCount(0);
});

test('reboot: screen off, boot screen, power-on, back home with a fresh session, in about 24 s', async ({ page }) => {
  test.setTimeout(60_000);
  await type(page, 'cd products');
  await expect(page).toHaveURL('/en/products/');
  const t0 = Date.now();
  await type(page, 'reboot');
  await expect(page.locator('.crt-dot')).toBeAttached();
  await expect(page).toHaveURL('/en/', { timeout: 4000 });
  await expect(page.locator('.crt-boot')).toBeAttached({ timeout: 4000 });
  await expect(page.locator('.crt-dot')).toHaveCount(0);
  await expect(page.locator('.crt-boot')).toHaveCount(0, { timeout: 30000 });
  await expect(page.locator('.crt-off')).toHaveCount(0); // the black behind the BIOS screen is gone too
  await expect(page.locator('.frame.powering')).toHaveCount(0, { timeout: 4000 });
  const took = Date.now() - t0;
  expect(took).toBeGreaterThan(15000);
  expect(took).toBeLessThan(32000);
  await expect(page.locator('#prompt-label')).toHaveText('visitor@taktx:~$');
  await expect(page.locator('.output h1')).toContainText('Same curiosity');
  await type(page, 'history');
  await expect(page.locator('.term-block').last()).toContainText('history');
  await expect(page.locator('.term-block').last()).not.toContainText('cd products');
});

test('display effects off removes every effect, persists, and the header switch toggles it', async ({ page }) => {
  await type(page, 'display');
  await expect(page.locator('.term-block').last()).toContainText('persistence');
  await type(page, 'display effects off');
  await expect.poll(() => htmlClass(page)).not.toContain('crt');
  expect(await page.locator('#cmd').evaluate((el) => getComputedStyle(el).caretColor)).not.toBe('rgba(0, 0, 0, 0)');
  expect(await page.locator('.screen').evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none');
  await type(page, 'cat about.md');
  await expect(page.locator('.afterimage')).toHaveCount(0);
  await page.reload();
  await expect.poll(() => htmlClass(page)).not.toContain('crt');
  await expect(page.locator('.fx-toggle')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.fx-toggle').click();
  await expect.poll(() => htmlClass(page)).toContain('crt-scanlines');
  await type(page, 'display scanlines off');
  await expect.poll(() => htmlClass(page)).not.toContain('crt-scanlines');
  await expect.poll(() => htmlClass(page)).toContain('crt-glow');
});

test('Guru Meditation on destructive commands: red, announced, dismissed with Enter', async ({ page }) => {
  await type(page, 'sudo rm -rf /');
  const guru = page.locator('.guru');
  await expect(guru).toBeVisible();
  await expect(guru).toHaveAttribute('role', 'alert');
  await expect(guru).toContainText('Software Failure.');
  await expect(guru).toContainText(/Guru Meditation #[0-9A-F]{8}\.[0-9A-F]{8}/);
  expect(await guru.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(121, 255, 170)'); // phosphor green
  // an empty screen: the overlay covers the whole terminal screen
  const [g, s] = await page.evaluate(() => [document.querySelector('.guru').getBoundingClientRect(), document.querySelector('.screen').getBoundingClientRect()].map((r) => [r.top, r.height]));
  expect(g).toEqual(s);
  await expect(guru).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(guru).toHaveCount(0);
  await expect(page.locator('#cmd')).toBeFocused();
  await expect(page.locator('.term-block').last()).toContainText('read-only website terminal');
  await type(page, 'guru');
  await expect(guru).toBeVisible();
  await guru.click();
  await expect(guru).toHaveCount(0);
  await type(page, 'help');
  await expect(page.locator('.commands-table')).not.toContainText('guru');
});

test('a real failure shows a Guru Meditation and the terminal keeps working', async ({ page }) => {
  await page.evaluate(() => { const orig = history.pushState; history.pushState = function () { history.pushState = orig; throw new Error('boom'); }; });
  await type(page, 'cat about.md');
  await expect(page.locator('.guru')).toContainText('#8000000B.');
  await page.keyboard.press('Escape');
  await expect(page.locator('.term-block').last()).toContainText('Something went wrong');
  await type(page, 'cat contact.md');
  await expect(page).toHaveURL('/en/contact/');
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('no blinking cursor, afterglow or power-on; native caret; static effects stay', async ({ page }) => {
    await page.evaluate(() => sessionStorage.removeItem('taktx.powered'));
    await page.reload();
    await page.waitForFunction(() => document.documentElement.classList.contains('crt'));
    const cls = await htmlClass(page);
    expect(cls).toContain('crt-scanlines');
    expect(cls).not.toContain('crt-cursor');
    expect(cls).not.toContain('crt-persistence');
    await expect(page.locator('.frame.powering')).toHaveCount(0);
    await type(page, 'cat about.md');
    await expect(page.locator('.afterimage')).toHaveCount(0);
    await type(page, 'display');
    await expect(page.locator('.term-block').last()).toContainText('reduced motion');
    await type(page, 'reboot');
    await expect(page).toHaveURL('/en/');
    await expect(page.locator('.crt-dot')).toHaveCount(0);
    expect(await htmlClass(page)).not.toContain('crt-interference');
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('crt:interfere', { detail: 'snow' })));
    await expect(page.locator('.crt-snow')).toHaveCount(0);
  });
});

test('interference: short disturbances that clean up after themselves; display interference off stops them', async ({ page }) => {
  await expect.poll(() => htmlClass(page)).toContain('crt-interference');
  const interfere = (kind) => page.evaluate((k) => document.dispatchEvent(new CustomEvent('crt:interfere', { detail: k })), kind);
  for (const [kind, sel] of [['tear', '.crt-tear'], ['snow', '.crt-snow'], ['band', '.crt-band']]) {
    await interfere(kind);
    await expect(page.locator(sel)).toHaveCount(1);
    expect(await page.locator(sel).evaluate((el) => [el.getAttribute('aria-hidden'), getComputedStyle(el).pointerEvents])).toEqual(['true', 'none']);
    await expect(page.locator(sel)).toHaveCount(0, { timeout: 3000 });
  }
  await interfere('dip');
  await expect(page.locator('html')).toHaveAttribute('data-interference', 'dip');
  await expect(page.locator('html')).not.toHaveAttribute('data-interference', /./, { timeout: 2000 });
  await type(page, 'display interference off');
  await expect.poll(() => htmlClass(page)).not.toContain('crt-interference');
  await interfere('snow');
  await expect(page.locator('.crt-snow')).toHaveCount(0);
  await type(page, 'display');
  await expect(page.locator('.term-block').last()).toContainText('interference');
});

test('any key skips the boot screen, and the key does not reach the prompt', async ({ page }) => {
  await page.evaluate(() => sessionStorage.removeItem('taktx.powered'));
  await page.reload();
  await expect(page.locator('.crt-boot')).toBeVisible();
  await page.keyboard.press('x');
  await expect(page.locator('.crt-boot')).toHaveCount(0);
  await expect(page.locator('#cmd')).toHaveValue('');
});

test('a first visit boots silently, with a sound on button that boots again with sound', async ({ page }) => {
  test.setTimeout(60_000);
  await page.evaluate(() => { sessionStorage.removeItem('taktx.powered'); localStorage.setItem('taktx.sound', 'off'); });
  await page.reload();
  const btn = page.locator('.boot-sound');
  await expect(btn).toBeVisible();
  await expect(page.locator('.boot-text')).toContainText('Memory test', { timeout: 8000 });
  await btn.click();
  await expect(page.locator('.crt-boot')).toBeVisible(); // not skipped: it boots again
  await expect(page.locator('.boot-text')).not.toContainText('Memory test');
  await expect(btn).toHaveCount(0); // sound is allowed now
  expect(await page.evaluate(() => localStorage.getItem('taktx.sound'))).toBeNull();
  await expect(page.locator('.boot-text')).toContainText('Memory test', { timeout: 8000 });
  await page.keyboard.press('x');
  await expect(page.locator('.crt-boot')).toHaveCount(0);
});

test('no boot screen with reduced motion', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/en/');
  await page.waitForFunction(() => document.documentElement.classList.contains('crt'));
  await expect(page.locator('.crt-boot')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.classList.contains('boot'))).toBe(false);
  await ctx.close();
});

test('mode 80x25 is a bare 80×25 terminal: text only, prompt after the output, clicks still work', async ({ page }, info) => {
  await type(page, 'mode 80x25');
  if (info.project.name === 'mobile') {
    await expect(page.locator('.output')).toContainText('not enough room');
    await expect(page.locator('html')).not.toHaveClass(/textmode/);
    await expect(page.locator('.tty')).toHaveCount(0);
    return;
  }
  const tty = page.locator('.tty');
  await expect(tty).toBeVisible();
  await expect(tty).toHaveAttribute('aria-hidden', 'true');
  const grid = await page.evaluate(() => {
    const t = document.querySelector('.tty');
    const fs = parseFloat(getComputedStyle(t).fontSize);
    const r = t.getBoundingClientRect();
    const lines = [...t.querySelectorAll('.tty-line')].map((l) => l.textContent.length);
    return { cols: r.width / (fs * 0.6), rows: r.height / (fs * 1.25), longest: Math.max(...lines) };
  });
  expect(Math.round(grid.cols)).toBe(80);
  expect(Math.round(grid.rows)).toBe(25);
  expect(grid.longest).toBeLessThanOrEqual(80);
  // The real page is still there for assistive technology, just not visible.
  await expect(page.locator('main#content')).toBeAttached();
  // Typing shows up on the prompt line with a block cursor.
  await page.locator('#cmd').fill('');
  await page.keyboard.type('ls products');
  await expect(page.locator('.tty-prompt')).toContainText('visitor@taktx:~$ ls products');
  await expect(page.locator('.tty-prompt .tc-cursor')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('.tty-lines')).toContainText('flow/');
  // Clicking a directory in the text runs the same command as in the normal view.
  await page.locator('.tty .tty-ref', { hasText: 'flow/' }).last().click();
  await expect(page).toHaveURL('/en/products/flow/');
  // Images are ASCII art on the grid.
  await expect(page.locator('.tty .tc-art').first()).toBeVisible();
  // Focus is back on the prompt: typing keeps working after a click.
  await page.keyboard.type('pwd');
  await page.keyboard.press('Enter');
  await expect(page.locator('.tty-lines')).toContainText('products/flow$ pwd');
  // Kept across reload; mode auto brings the normal page back.
  await page.reload();
  await expect(page.locator('.tty')).toBeVisible();
  await type(page, 'mode auto');
  await expect(page.locator('.tty')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/textmode/);
});

test('less in mode 80x25 pages by rows with a reverse-video status line', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '80×25 does not fit a phone in portrait');
  await type(page, 'mode 80x25');
  await type(page, 'less portfolio/README.md');
  await expect(page.locator('.tty-bar')).toBeVisible();
  await expect(page.locator('.tty-bar')).toContainText('less: portfolio/README.md');
  const before = await page.locator('.tty-scroll').evaluate((e) => e.scrollTop);
  await page.keyboard.press(' ');
  expect(await page.locator('.tty-scroll').evaluate((e) => e.scrollTop)).toBeGreaterThan(before);
  await page.keyboard.press('q');
  await expect(page.locator('.tty-bar')).toBeHidden();
  await expect(page.locator('.tty-prompt')).toBeVisible();
});

test('the glass over the screen switches with display glass; degauss is listed in help', async ({ page }) => {
  await expect.poll(() => htmlClass(page)).toContain('crt-glass');
  await expect(page.locator('.shell .tube-glass')).toHaveAttribute('aria-hidden', 'true');
  expect(await page.locator('.tube-glass').evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  await type(page, 'display glass off');
  await expect.poll(() => htmlClass(page)).not.toContain('crt-glass');
  await expect(page.locator('.tube-glass')).toBeHidden();
  await type(page, 'display glass on');
  await type(page, 'degauss');
  await expect(page.locator('#output')).toContainText('degaussed');
  await type(page, 'help');
  await expect(page.locator('#output')).toContainText('Degauss the picture tube');
});

test('banging on the set: a jolt, sometimes a rolling picture that the next bang fixes; a triple click on the bezel bangs too', async ({ page }) => {
  await page.evaluate(() => { Math.random = () => 0.9; }); // no roll on the first bang
  await page.locator('.terminal-bar').dispatchEvent('click', { detail: 3 });
  await expect(page.locator('#output')).toContainText('The picture jumps and settles');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('taktx.history') ?? '[]'))).not.toContain('bang');
  await page.evaluate(() => { Math.random = () => 0.1; });
  await type(page, 'bang');
  await expect(page.locator('#output')).toContainText('Now the picture rolls');
  await expect(page.locator('.crt-vroll')).toBeAttached();
  await type(page, 'whack');
  await expect(page.locator('#output')).toContainText('Picture locked');
  await expect(page.locator('.crt-vroll')).toHaveCount(0);
  await type(page, 'klap');
  await expect(page.locator('#output')).toContainText('Banging rarely helps');
  await expect(page.locator('#output [data-cmd="degauss"]').last()).toBeVisible();
  await type(page, 'help');
  await expect(page.locator('#output')).toContainText('Bang on the side of the monitor');
  await expect(page.locator('#output')).not.toContainText('whack');
});

test('mode 80x25 has its own display settings, all on by default; the glass and bang move to the text screen', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'no room for 80×25 on a phone');
  await type(page, 'display effects off');
  await expect.poll(() => htmlClass(page)).not.toMatch(/\bcrt\b/);
  await type(page, 'mode 80x25');
  await expect(page.locator('.tty')).toBeVisible();
  await expect.poll(() => htmlClass(page)).toMatch(/\bcrt\b.*crt-glass|crt-glass.*\bcrt\b/);
  await expect(page.locator('.tty .tube-glass')).toBeAttached();
  await type(page, 'display');
  await expect(page.locator('.tty')).toContainText('settings of mode 80x25');
  await page.evaluate(() => { Math.random = () => 0.9; });
  await type(page, 'bang');
  await expect(page.locator('.tty')).toContainText('The picture jumps and settles');
  await type(page, 'display glow off');
  await expect.poll(() => htmlClass(page)).not.toContain('crt-glow');
  await type(page, 'mode auto');
  await expect(page.locator('.tty')).toHaveCount(0);
  await expect.poll(() => htmlClass(page)).not.toMatch(/\bcrt\b/);
  await expect(page.locator('.shell .tube-glass')).toBeAttached();
  await type(page, 'mode 80x25');
  await expect.poll(() => htmlClass(page)).toMatch(/\bcrt\b/);
  await expect.poll(() => htmlClass(page)).not.toContain('crt-glow');
});
