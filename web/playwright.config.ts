import { defineConfig, devices } from '@playwright/test';

/* Smoke tests for public pages against `next dev`. They need no Supabase project: placeholder env is enough because
   the login page renders without calling Supabase. Run `npx playwright install chromium` once, or set
   PLAYWRIGHT_CHROME=1 to use the installed Google Chrome. */
const PORT = Number(process.env.E2E_PORT || 3217);
const BASE = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  reporter: 'list',
  use: { baseURL: BASE, trace: 'retain-on-failure' },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], ...(process.env.PLAYWRIGHT_CHROME ? { channel: 'chrome' } : {}) } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...(process.env.PLAYWRIGHT_CHROME ? { channel: 'chrome' } : {}) } },
  ],
  webServer: {
    command: `next dev --port ${PORT} --hostname 127.0.0.1`,
    url: `${BASE}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_placeholder',
      ALLOWED_EMAILS: process.env.ALLOWED_EMAILS || 'owner@example.com',
      NEXT_PUBLIC_SITE_URL: BASE,
      AI_MODE: 'mock',
    },
  },
});
