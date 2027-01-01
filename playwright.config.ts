import { defineConfig, devices } from "@playwright/test";

const testDbUrl = process.env.NEWSLETTER_TEST_DB_URL;
const testDbKey = process.env.NEWSLETTER_TEST_DB_KEY;
if (testDbUrl && (testDbUrl !== "http://127.0.0.1:3102" || !testDbKey)) {
  throw new Error(
    "Newsletter integration tests require a local Data API on port 3102 and a test key.",
  );
}

export default defineConfig({
  testDir: "./tests",
  outputDir: "output/playwright/test-results",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: "line",
  use: {
    baseURL: "http://localhost:3100",
    channel: process.env.PLAYWRIGHT_CHROME_CHANNEL,
    launchOptions: { chromiumSandbox: true },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile-chromium",
      use: {
        ...devices["Desktop Chrome"],
        hasTouch: true,
        viewport: { width: 375, height: 812 },
      },
    },
  ],
  webServer: [
    ...(testDbUrl
      ? [
          {
            command: "node tests/fixtures/newsletter-mail.mjs",
            url: "http://127.0.0.1:3103/emails",
            reuseExistingServer: false,
          },
        ]
      : []),
    {
      command: "npm run dev -- --hostname localhost --port 3100",
      env: {
        SKIP_ENV_VALIDATION: "1",
        SUPABASE_URL: testDbUrl ?? "http://127.0.0.1:3102",
        SUPABASE_SERVICE_ROLE_KEY: testDbKey ?? "local-test-key",
        RESEND_API_KEY: "local-test-key",
        RESEND_BASE_URL: "http://127.0.0.1:3103",
        NEXT_PUBLIC_SITE_URL: "http://localhost:3100",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: testDbUrl
          ? ""
          : "1x00000000000000000000AA",
      },
      url: "http://localhost:3100",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
