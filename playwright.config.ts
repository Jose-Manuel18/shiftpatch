import { defineConfig, devices } from "@playwright/test";
import { DEFAULT_APP_PORT, DEFAULT_DB_PORT, databaseUrl } from "./e2e/support/local-db";

// The browser suite (task F6). Run it with `pnpm e2e`, which picks two free ports first. Playwright then starts:
//   1. a throwaway Postgres (PGlite behind a socket, e2e/db-server.mts) with the migrations and the spec's seed data
//   2. the production build of the app, pointed at that database and nothing else
// Tests share one database, so they run one at a time, and each starts by loading the seed data again.

const appPort = Number(process.env.E2E_PORT ?? DEFAULT_APP_PORT);
const dbPort = Number(process.env.E2E_DB_PORT ?? DEFAULT_DB_PORT);
const dbUrl = databaseUrl(dbPort);

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: `http://localhost:${appPort}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "tsx e2e/db-server.mts",
      port: dbPort,
      env: { E2E_DB_PORT: String(dbPort) },
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      command: `next build && next start --hostname 127.0.0.1 --port ${appPort}`,
      url: `http://localhost:${appPort}`,
      timeout: 600_000,
      reuseExistingServer: false,
      env: {
        // Both address variables, so nothing in `.env.local` (the shared dev database) can be picked up instead.
        DATABASE_URL: dbUrl,
        DATABASE_URL_UNPOOLED: dbUrl,
        JWT_SECRET: "e2e-secret-e2e-secret-e2e-secret-1234",
        NEXT_TELEMETRY_DISABLED: "1",
        // No analytics key, so the suite never loads PostHog or sends anything, even if `.env.local` has a key (it must not).
        NEXT_PUBLIC_POSTHOG_KEY: "",
      },
    },
  ],
});
