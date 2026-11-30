import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  globalSetup: './tests/e2e/setup.ts',
  use: {
    baseURL: 'http://127.0.0.1:8787',
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && npx wrangler dev --persist-to test-results/d1 --port 8787 '
      + '--var ENVIRONMENT:local --var DEV_USER_LEGACY_ID:10001',
    url: 'http://127.0.0.1:8787',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
