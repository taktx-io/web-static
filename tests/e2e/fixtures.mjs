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
    // E2E_CPU_THROTTLE=4 slows the browser's CPU down (Chrome DevTools throttling): a busy machine
    // on demand, to find timing races. Off by default.
    const rate = Number(process.env.E2E_CPU_THROTTLE || 0);
    if (rate > 1) {
      try { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate }); } catch { /* not Chromium */ }
    }
    await use(page);
  },
});
export { expect };
