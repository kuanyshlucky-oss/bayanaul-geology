import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', testMatch: '**/*.spec.mjs', timeout: 30000, retries: 0, reporter: [['list']],
  webServer: { command: 'node e2e/serve.mjs', url: 'http://127.0.0.1:4173/', reuseExistingServer: true, timeout: 20000 },
  use: { baseURL: 'http://127.0.0.1:4173/' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 5'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'safari-desktop', use: { ...devices['Desktop Safari'] } },
    { name: 'iphone', use: { ...devices['iPhone 13'] } },
  ],
});
