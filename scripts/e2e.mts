// Usage: pnpm e2e [playwright options]   e.g. pnpm e2e e2e/nurse.e2e.ts --headed
// Picks three free local ports (the app, the test database, and a second app server with analytics on), then runs Playwright, which
// starts the database and the production build of the app by itself (see playwright.config.ts).
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

const env = {
  ...process.env,
  E2E_PORT: process.env.E2E_PORT ?? String(await freePort()),
  E2E_DB_PORT: process.env.E2E_DB_PORT ?? String(await freePort()),
  // The second app server, for the analytics tests (it only ever sends to a file, never to PostHog).
  E2E_KEYED_PORT: process.env.E2E_KEYED_PORT ?? String(await freePort()),
};
// Playwright's own command line, run with this Node: no shell, so it behaves the same on macOS, Linux and Windows.
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const child = spawn(process.execPath, [cli, "test", ...process.argv.slice(2)], { stdio: "inherit", env });
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
