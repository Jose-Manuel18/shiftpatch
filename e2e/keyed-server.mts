// The second app server of the browser suite: the same production build, started with a PostHog key and a secret, and with PostHog
// replaced by a file (e2e/support/posthog-capture.cjs). It waits for the first server (which builds) to answer, so the build is done.
// Started by Playwright (see playwright.config.ts). Never talks to PostHog.

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";

const first = Number(process.env.E2E_PORT);
const port = Number(process.env.E2E_KEYED_PORT);
if (!Number.isInteger(first) || !Number.isInteger(port)) throw new Error("E2E_PORT and E2E_KEYED_PORT are not set. Run the suite with `pnpm e2e`.");

for (;;) {
  const answered = await fetch(`http://127.0.0.1:${first}/api/me`).then(() => true, () => false);
  if (answered) break;
  await sleep(1000);
}

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const child = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", String(port)], { stdio: "inherit", env: process.env });
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
