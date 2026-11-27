import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { DEFAULT_APP_PORT, DEFAULT_DB_PORT, databaseUrl } from "./e2e/support/local-db";
import { captureFile, DEFAULT_KEYED_PORT } from "./e2e/support/posthog";

// The browser suite (task F6). Run it with `pnpm e2e`, which picks two free ports first. Playwright then starts:
//   1. a throwaway Postgres (PGlite behind a socket, e2e/db-server.mts) with the migrations and the spec's seed data
//   2. the production build of the app, pointed at that database and nothing else
//   3. the same build started a second time WITH a PostHog key and an analytics secret, and with PostHog replaced by a file
//      (e2e/keyed-server.mts), for the analytics tests (project "keyed"). Nothing is ever sent to PostHog.
// Tests share one database, so they run one at a time, and each starts by loading the seed data again.

const appPort = Number(process.env.E2E_PORT ?? DEFAULT_APP_PORT);
const dbPort = Number(process.env.E2E_DB_PORT ?? DEFAULT_DB_PORT);
const keyedPort = Number(process.env.E2E_KEYED_PORT ?? DEFAULT_KEYED_PORT);
const dbUrl = databaseUrl(dbPort);
const KEYED = "**/*keyed*.e2e.ts";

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
  projects: [
    { name: "chromium", testIgnore: KEYED, use: { ...devices["Desktop Chrome"] } },
    { name: "keyed", testMatch: KEYED, use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${keyedPort}` } },
  ],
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
    {
      command: "tsx e2e/keyed-server.mts",
      url: `http://localhost:${keyedPort}`,
      timeout: 600_000,
      reuseExistingServer: false,
      env: {
        E2E_PORT: String(appPort),
        E2E_KEYED_PORT: String(keyedPort),
        DATABASE_URL: dbUrl,
        DATABASE_URL_UNPOOLED: dbUrl,
        JWT_SECRET: "e2e-secret-e2e-secret-e2e-secret-1234",
        NEXT_TELEMETRY_DISABLED: "1",
        // A key that belongs to no project, and a secret that belongs to no deployment. PostHog is replaced by a file, so no event leaves.
        NEXT_PUBLIC_POSTHOG_KEY: "phc_e2e_not_a_real_project_key",
        ANALYTICS_ID_SECRET: "e2e-analytics-secret-e2e-analytics-secret-1234",
        ANALYTICS_REQUIRE_CONSENT: "",
        E2E_POSTHOG_CAPTURE_FILE: captureFile(appPort),
        // Forward slashes: NODE_OPTIONS reads a backslash as an escape, so a Windows path would lose them.
        NODE_OPTIONS: `--require "${path.resolve("e2e/support/posthog-capture.cjs").replaceAll("\\", "/")}"`,
      },
    },
  ],
});
