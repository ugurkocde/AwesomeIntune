import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3101";

export default defineConfig({
  testDir: "./tests",
  testMatch: "newsletter.production.ts",
  outputDir: "output/playwright/production-results",
  reporter: "line",
  use: { baseURL },
  webServer: {
    // Next.js writes TypeScript diagnostics to stdout during the build.
    stdout: "pipe",
    command:
      "npm run build && npm run start -- --hostname 127.0.0.1 --port 3101",
    env: {
      SKIP_ENV_VALIDATION: "1",
      OPENAI_API_KEY: "local-test-key",
      SUPABASE_URL: "http://127.0.0.1:3102",
      SUPABASE_SERVICE_ROLE_KEY: "local-test-key",
      RESEND_API_KEY: "local-test-key",
      RESEND_BASE_URL: "http://127.0.0.1:3103",
      NEXT_PUBLIC_SITE_URL: baseURL,
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
    },
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
