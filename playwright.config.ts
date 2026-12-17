import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4186';

export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
});
