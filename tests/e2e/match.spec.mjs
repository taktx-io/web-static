// The assignment check (match, ADR 0009) against the labelled MOCK provider: paste, upload (.docx,
// .pdf, read in the browser), drop, verdict, sources, and nothing sent before submit.
import { test, expect } from './fixtures.mjs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const type = async (page, cmd) => { await page.locator('#cmd').fill(cmd); await page.locator('#cmd').press('Enter'); };
const JAVA = 'We are looking for a senior Java engineer with Camunda and Kafka experience for a process automation platform, six months.';

test('match: a pasted assignment gets a verdict, an answer with sources and a contact suggestion; sent once', async ({ page }) => {
  const calls = [];
  page.on('request', (r) => { if (r.url().includes('/api/assistant/match')) calls.push(r.postDataJSON()); });
  await page.goto('/en/');
  await type(page, 'match');
  const block = page.locator('.term-block').last();
  await expect(block.locator('.ai-question')).toHaveText('Does your assignment fit TaktX?');
  const area = block.locator('.match-text');
  await expect(area).toBeFocused();
  await area.fill('Java dev');
  await block.locator('.match-submit').click();
  await expect(block.locator('.match-status')).toContainText('rather short');
  expect(calls).toHaveLength(0);
  await area.fill(JAVA);
  await expect(block.locator('.match-count')).toContainText(`${JAVA.length} /`);
  await block.locator('.match-submit').click();
  await expect(block.locator('.match-verdict')).toHaveText('Strong match', { timeout: 10_000 });
  await expect(block).toContainText('MOCK PROVIDER');
  await expect(block.locator('.match-form')).toHaveCount(0);
  await expect(block.locator('.related-row').first()).toBeVisible();
  await page.locator('.mode[data-mode="explore"]').click();
  await expect(block.locator('.ai-meta')).toContainText('→ contact');
  expect(calls).toEqual([{ text: JAVA, lang: 'en' }]);
});

test('match: a .NET test assignment is not a strong match; Dutch alias opdracht works', async ({ page }) => {
  await page.goto('/');
  await type(page, 'opdracht');
  const block = page.locator('.term-block').last();
  await block.locator('.match-text').fill('Gezocht: .NET testengineer voor C# applicaties, handmatig en geautomatiseerd testen, zes maanden in Utrecht.');
  await block.locator('.match-submit').click();
  await expect(block.locator('.match-verdict')).toHaveText('Geen sterke match', { timeout: 10_000 });
  await expect(block.locator('.match-verdict')).toHaveAttribute('data-verdict', 'weak');
  await expect(block.locator('.match-profile-open')).toHaveCount(0);
});

test('match: requirements as a table with sources; a hard requirement outside the portfolio makes it weak', async ({ page }) => {
  await page.goto('/en/');
  await type(page, 'match');
  let block = page.locator('.term-block').last();
  await block.locator('.match-text').fill(JAVA);
  await block.locator('.match-submit').click();
  const table = block.locator('.match-table table');
  await expect(table.locator('caption')).toContainText('Requirements and wishes');
  await expect(table.locator('tr[data-status="shown"] td').first()).toHaveText(/java/i);
  await expect(table.locator('tr[data-status="shown"] td').nth(1)).toHaveText('must');
  await expect(table.locator('tr[data-status="shown"] td').nth(2)).toHaveText('shown');
  await expect(table.locator('tr[data-status="shown"] a[data-vpath]')).toHaveText('Portfolio');
  // Source markers choose the pages listed under the answer but are not shown in the text.
  await expect(block.locator('.ai-text')).not.toContainText('[1]');
  await expect(block.locator('.ai-sources')).toContainText('portfolio/README.md');
  await expect(table.locator('tr[data-status="verify"] td').nth(2)).toHaveText('to discuss');
  await expect(block.locator('.match-note')).toBeHidden();

  await type(page, 'match');
  block = page.locator('.term-block').last();
  await block.locator('.match-text').fill('Backend engineer wanted for .NET 8 services with Kafka, twelve months, hybrid in Utrecht.');
  await block.locator('.match-submit').click();
  await expect(block.locator('.match-verdict')).toHaveAttribute('data-verdict', 'weak', { timeout: 10_000 });
  await expect(block.locator('.match-note')).toContainText('A hard requirement lies outside');
  await expect(block.locator('.match-table tr[data-status="no"] td').nth(2)).toHaveText('outside the portfolio');
});

test('match: a profile for the assignment from public pages, printed on its own', async ({ page }) => {
  await page.goto('/');
  await type(page, 'match');
  const block = page.locator('.term-block').last();
  await block.locator('.match-text').fill('Gezocht: Java-ontwikkelaar met Camunda 8 en Kafka voor een platform voor procesautomatisering, negen maanden.');
  await block.locator('.match-submit').click();
  await expect(block.locator('.match-verdict')).toHaveText('Sterke match', { timeout: 10_000 });
  await page.locator('.mode[data-mode="explore"]').click();
  await block.locator('.match-profile-open').click();
  const sheet = block.locator('.match-profile');
  await expect(sheet.locator('h2')).toHaveText('Profiel voor deze opdracht');
  await expect(sheet.locator('h2')).toBeFocused();
  await expect(sheet).toContainText('Geen cv en geen aanbieding');
  await expect(sheet.locator('.match-table tr')).not.toHaveCount(0);
  await expect(sheet.locator('h3')).toContainText(['Match', 'Over TaktX', 'Contact']);
  await expect(sheet.locator('a[data-vpath="about.md"]')).toBeVisible();
  await expect(block.locator('.match-profile-open')).toHaveCount(0);
  await page.evaluate(() => {
    window.__printed = null;
    window.print = () => { window.__printed = { own: !!document.getElementById('profile-print'), cls: document.documentElement.classList.contains('print-profile') }; };
  });
  await sheet.getByRole('button', { name: /afdrukken/ }).click();
  expect(await page.evaluate(() => window.__printed)).toEqual({ own: true, cls: true });
  await expect(page.locator('#profile-print')).toHaveCount(0, { timeout: 3000 });
  // What the printer gets: the profile alone, the page itself hidden.
  await page.evaluate(() => { const c = document.querySelector('.match-profile').cloneNode(true); c.id = 'profile-print'; document.body.append(c); document.documentElement.classList.add('print-profile'); });
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#profile-print')).toBeVisible();
  await expect(page.locator('.shell')).toBeHidden();
  await expect(page.locator('#profile-print .match-profile-url').first()).toBeVisible();
});

test('match: a .docx and a .pdf are read in the browser into the field; nothing is uploaded', async ({ page }) => {
  const calls = [];
  page.on('request', (r) => { if (r.method() === 'POST') calls.push(r.url()); });
  await page.goto('/');
  await type(page, 'match');
  const block = page.locator('.term-block').last();
  await block.locator('input[type=file]').setInputFiles(fixture('assignment.docx'));
  await expect(block.locator('.match-status')).toContainText('assignment.docx');
  await expect(block.locator('.match-text')).toHaveValue(/Camunda 8.*\nDuur: 6 maanden/s);
  await expect(block.locator('.match-text')).toHaveValue(/Kubernetes & je adviseert/);
  await block.locator('input[type=file]').setInputFiles(fixture('assignment.pdf'));
  await expect(block.locator('.match-text')).toHaveValue(/Java, Flowable and Kafka/, { timeout: 15_000 });
  await block.locator('input[type=file]').setInputFiles({ name: 'cv.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await expect(block.locator('.match-status')).toContainText('cv.exe');
  expect(calls).toHaveLength(0);
});

test('match: a file dropped on the terminal opens the check with its text', async ({ page }) => {
  await page.goto('/en/');
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['Backend engineer wanted: Java 21, Spring Boot and BPMN on Camunda, hybrid, starting soon.'], 'job.txt', { type: 'text/plain' }));
    const screen = document.querySelector('.screen');
    screen.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    screen.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  const block = page.locator('.term-block').last();
  await expect(block.locator('.match-text')).toHaveValue(/Java 21, Spring Boot/);
  await expect(block.locator('.match-status')).toContainText('job.txt');
});

test('match: the form and the result have no accessibility violations (WCAG 2.2 AA, best practice)', async ({ page }) => {
  const scan = async () => {
    await page.addScriptTag({ path: axePath });
    return page.evaluate(async () => (await window.axe.run('.match-block', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }))
      .violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`));
  };
  await page.goto('/en/');
  await type(page, 'match');
  const block = page.locator('.term-block').last();
  await expect(block.locator('.match-text')).toBeVisible();
  expect(await scan()).toEqual([]);
  await block.locator('.match-text').fill(JAVA);
  await block.locator('.match-submit').click();
  await expect(block.locator('.match-verdict')).toBeVisible({ timeout: 10_000 });
  await expect(block.locator('.ai-meta')).toContainText('match');
  expect(await scan()).toEqual([]);
  await page.locator('.mode[data-mode="explore"]').click();
  await block.locator('.match-profile-open').click();
  await expect(block.locator('.match-profile h2')).toBeVisible();
  expect(await scan()).toEqual([]);
});
