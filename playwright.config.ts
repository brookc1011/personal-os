// End-to-end tests (D-011): the real UI in installed Chrome, against `wrangler dev` and Vite.
// Run with `npm run test:e2e`. Both servers are started here and stopped when the run ends.
import { defineConfig } from '@playwright/test';
import { API_ORIGIN, API_PORT, UI_ORIGIN, UI_PORT, WORKSPACES, emailFor } from './e2e/env';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: UI_ORIGIN,
    // Uses the Chrome already installed on this machine; no Playwright browser download.
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `node e2e/start-api.mjs ${API_PORT} ${WORKSPACES.map(emailFor).join(',')}`,
      url: `${API_ORIGIN}/api/me`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `npx vite --host 127.0.0.1 --port ${UI_PORT} --strictPort`,
      url: UI_ORIGIN,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { POS_API_PORT: String(API_PORT), POS_DEV_EMAIL: emailFor('capture') },
    },
  ],
});
