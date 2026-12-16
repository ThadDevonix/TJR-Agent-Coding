import { defineConfig } from '@playwright/test';
import path from 'node:path';
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5173', headless: true },
  webServer: {
    command: 'npm run dev',
    env: { STUDIO_DATA_DIR: path.resolve('.studio/e2e', String(Date.now())) },
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
    timeout: 30000,
  },
  reporter: 'list',
});
