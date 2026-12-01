import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

const credentials = process.env.ALGOLEARN_LIVE_CREDENTIALS_FILE || '.env.live.local';
if (existsSync(credentials)) loadEnvFile(credentials);
process.env.ALGOLEARN_LIVE_UI_CHECK = '1';

/** Read-only UI checks against an already running real backend; no fixtures or dev servers. */
export default defineConfig({
  testDir: './e2e', testMatch: 'live-ui-parity.spec.ts', workers: 1, fullyParallel: false,
  timeout: 180_000, reporter: 'list', outputDir: '/tmp/algolearner-live-ui-artifacts',
  use: {
    baseURL: process.env.ALGOLEARN_LIVE_UI_URL || 'http://127.0.0.1:3000',
    browserName: 'chromium', trace: 'off', screenshot: 'off', video: 'off',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined),
      args: ['--no-sandbox'],
    },
  },
});
