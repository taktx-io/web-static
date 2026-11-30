// Shared Playwright fixtures. The boot screen (first visit of a session) covers the page for about
// 2 s and swallows the first key or click, so ordinary tests start as if this tab had already booted.
// The marker makes this happen only at the first navigation: a test that clears taktx.powered and
// reloads gets the real boot screen.
import { test as base, expect } from '@playwright/test';

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      try {
        if (!sessionStorage.getItem('taktx.e2e')) {
          sessionStorage.setItem('taktx.e2e', '1');
          sessionStorage.setItem('taktx.powered', '1');
        }
      } catch { /* no storage: no boot screen either */ }
    });
    await use(page);
  },
});
export { expect };
