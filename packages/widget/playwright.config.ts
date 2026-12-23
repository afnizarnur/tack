import { defineConfig, devices } from '@playwright/test'

const ci = !!process.env.CI

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: '**/touch.spec.ts' },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: '**/touch.spec.ts' },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: '**/sign-in.spec.ts' },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
      testMatch: '**/themes.spec.ts',
    },
    {
      name: 'touch',
      use: { ...devices['iPhone 14'], browserName: 'chromium' },
      testMatch: '**/touch.spec.ts',
    },
  ],
  webServer: [
    {
      name: 'api',
      command:
        'bun ../widget/e2e/port-free.ts 8787 && bun run --cwd ../widget build && bun scripts/seed-local.ts wrangler.e2e.jsonc ../widget/e2e/.wrangler-state && bunx wrangler dev --local --config wrangler.e2e.jsonc --port 8787 --var GOOGLE_CLIENT_ID:e2e-client --var GOOGLE_CLIENT_SECRET:e2e-secret --var OWNER_EMAIL:owner@example.com --persist-to ../widget/e2e/.wrangler-state --show-interactive-dev-session=false',
      cwd: '../api',
      url: 'http://localhost:8787/health',
      reuseExistingServer: false,
      timeout: 120_000,
      env: { WRANGLER_SEND_METRICS: 'false' },
    },
    {
      name: 'google',
      command: 'bun e2e/port-free.ts 4180 && bun e2e/google.ts',
      url: 'http://localhost:4180/',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      name: 'fixtures',
      command: 'bun e2e/port-free.ts 4173 && bun e2e/serve.ts',
      url: 'http://localhost:4173/basic.html',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
})
