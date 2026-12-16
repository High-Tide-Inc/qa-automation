import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

// Local runs read qa-automation/.env (values are never printed). CI passes the same names as GitHub secrets.
if (fs.existsSync('.env')) process.loadEnvFile('.env');

// Optional: Cloudflare clearance from a person-verified session (npm run cc:session). Local runs only.
const CC_SESSION = '.auth/cc-cloudflare.json';

// Shopify Crawler access signature (CC_SIGNATURE_*): added to cannacabana.com requests only, see helpers/cannacabana.ts.

// Optional: PW_CHANNEL=chrome uses the installed Google Chrome, for machines where Playwright has no Chromium build (e.g. Ubuntu 20.04).
// Video is off in that case: it needs Playwright's own ffmpeg, which is missing there too. Traces and screenshots still work.
const PW_CHANNEL = process.env.PW_CHANNEL;

/**
 * High Tide QA automation.
 * SITE_URL selects the store under test (default: Smoke Cartel live site, read-only checks only).
 * Rules (QA Test Strategy, sections 6 and 15): no orders, no payments, no account changes on production.
 */
const SITE_URL = process.env.SITE_URL || 'https://www.smokecartel.com';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,          // be gentle with live stores
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    baseURL: SITE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    userAgent: 'HighTide-QA-Automation/0.1 (+internal QA smoke tests)',
    ...(PW_CHANNEL ? { channel: PW_CHANNEL, video: 'off' as const } : {}),
  },
  projects: [
    { name: 'api', testDir: './tests/api' },
    { name: 'desktop-chrome', testDir: './tests/frontend', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chrome', testDir: './tests/frontend', use: { ...devices['Pixel 7'] } },
    // Canna Cabana web storefront (live production, read-only). Run with: npm run test:cc
    {
      name: 'cc-web',
      testDir: './tests/cannacabana',
      fullyParallel: false,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: 'https://cannacabana.com',
        actionTimeout: 30_000, // a blocked click fails in 30 s instead of hanging until the test timeout
        userAgent: 'HighTide-QA-Automation/0.1 (+internal QA smoke tests)',
        viewport: { width: 1280, height: 900 },
        ...(fs.existsSync(CC_SESSION) ? { storageState: CC_SESSION } : {}),
      },
    },
  ],
});
