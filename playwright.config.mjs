// End-to-end tests for the company site. Serves a built directory the way GitHub Pages does, with the
// assistant service (labelled MOCK provider) behind /api/assistant/ as in production.
//   npm run test:e2e                     builds dist/site and tests it
//   E2E_DIR=dist/pages npx playwright test   tests the full composed site (after npm run build)
//   E2E_BASE_URL=http://localhost:8080 npx playwright test   tests a running stack (tools/local-stack.sh)
import { defineConfig, devices } from '@playwright/test';

const dir = process.env.E2E_DIR ?? 'dist/site';
const port = Number(process.env.E2E_PORT ?? 4173);
const assistantPort = port + 1;
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: external ?? `http://localhost:${port}`, trace: 'off' },
  webServer: external ? undefined : [
    { command: `node assistant/src/server.mjs`, port: assistantPort, reuseExistingServer: false,
      env: { ASSISTANT_PROVIDER: 'mock', SITE_DIR: dir, STATE_DIR: '.assistant-state', PORT: String(assistantPort), RATE_PER_MINUTE: '1000', RATE_PER_DAY: '100000', GLOBAL_PER_MINUTE: '100000', MATCH_RATE_PER_MINUTE: '1000', MATCH_RATE_PER_DAY: '100000', MATCH_GLOBAL_PER_MINUTE: '100000', MATCH_GLOBAL_PER_DAY: '100000' } },
    { command: `node tools/serve.mjs ${dir} ${port}`, port, reuseExistingServer: false, env: { ASSISTANT_URL: `http://localhost:${assistantPort}` } },
  ],
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
