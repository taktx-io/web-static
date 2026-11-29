// End-to-end tests for the company site. Serves a built directory the way GitHub Pages does.
//   npm run test:e2e                     builds dist/site and tests it
//   E2E_DIR=dist/pages npx playwright test   tests the full composed site (after npm run build)
import { defineConfig, devices } from '@playwright/test';

const dir = process.env.E2E_DIR ?? 'dist/site';
const port = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'off' },
  webServer: { command: `node tools/serve.mjs ${dir} ${port}`, port, reuseExistingServer: false },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
