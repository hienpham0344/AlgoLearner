import { defineConfig } from '@playwright/test';

process.env.NO_PROXY = process.env.NO_PROXY
  ? `${process.env.NO_PROXY},127.0.0.1,localhost`
  : '127.0.0.1,localhost';
process.env.no_proxy = process.env.NO_PROXY;

const chromeExecutablePath = process.env.PLAYWRIGHT_CHROME_PATH || '/usr/bin/google-chrome';

export default defineConfig({
  testDir: './e2e',
  testMatch: 'live-full-*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    browserName: 'chromium',
    launchOptions: {
      executablePath: chromeExecutablePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--proxy-bypass-list=<-loopback>,127.0.0.1,localhost',
      ],
    },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
