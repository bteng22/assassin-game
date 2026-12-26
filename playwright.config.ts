import { defineConfig, devices } from "@playwright/test";
import { SUPER_ADMIN_CODE } from "./e2e/env";

const PORT = 3200;
// Set to test a deployed site instead, e.g. as a smoke test after deploying.
const DEPLOYED_URL = process.env.PLAYWRIGHT_BASE_URL;

// By default runs against a local production build. Needs Postgres (docker compose up -d) with
// migrations applied.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["iPhone 13"],
    baseURL: DEPLOYED_URL ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "mobile-chromium", use: { browserName: "chromium" } }],
  webServer: DEPLOYED_URL
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${PORT}`,
        url: `http://localhost:${PORT}`,
        timeout: 240_000,
        reuseExistingServer: !process.env.CI,
        env: {
          DATABASE_URL: process.env.DATABASE_URL ?? "postgres://assassin:assassin@localhost:5432/assassin",
          SUPER_ADMIN_CODE,
        },
      },
});
