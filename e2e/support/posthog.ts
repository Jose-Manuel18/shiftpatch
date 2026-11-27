import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// The keyed e2e server writes every request it makes to PostHog into this file (e2e/support/posthog-capture.cjs). The tests read it.

export const DEFAULT_KEYED_PORT = 3101;

/** The same path in the config (which gives it to the server) and in the tests (which read it), from the app's port. */
export const captureFile = (appPort: number) => path.join(tmpdir(), `shiftpatch-e2e-posthog-${appPort}.jsonl`);

const file = () => captureFile(Number(process.env.E2E_PORT ?? 3100));

export type Captured = {
  /** `server` is `posthog-node` (our business events), `browser` is what the page sent through `/ingest`. */
  source: "server" | "browser";
  event: string;
  distinctId: string | undefined;
  properties: Record<string, unknown>;
  set: unknown;
  /** The raw event, for "nothing in it" checks. */
  raw: string;
};

export function clearCapture(): void {
  if (existsSync(file())) writeFileSync(file(), "");
  else appendFileSync(file(), "");
}

export function removeCapture(): void {
  rmSync(file(), { force: true });
}

type Loose = { event?: unknown; distinct_id?: unknown; properties?: Record<string, unknown>; $set?: unknown; batch?: Loose[] };

/** Every event captured so far, in order. */
export function captured(): Captured[] {
  if (!existsSync(file())) return [];
  const found: Captured[] = [];
  for (const line of readFileSync(file(), "utf8").split("\n")) {
    if (!line) continue;
    const request = JSON.parse(line) as { url: string; text: string };
    const source: Captured["source"] = request.url.includes("/i/v1/analytics/events") ? "server" : "browser";
    let body: unknown;
    try {
      body = JSON.parse(request.text);
    } catch {
      // Say so, instead of looking like nothing was sent.
      found.push({ source, event: `unreadable request to ${request.url}`, distinctId: undefined, properties: {}, set: undefined, raw: request.text.slice(0, 200) });
      continue;
    }
    const items: Loose[] = Array.isArray(body) ? body : (body as Loose).batch ?? [body as Loose];
    for (const item of items) {
      if (typeof item.event !== "string") continue;
      const properties = item.properties ?? {};
      found.push({
        source,
        event: item.event,
        distinctId: (item.distinct_id ?? properties.distinct_id) as string | undefined,
        properties,
        set: item.$set ?? properties.$set,
        raw: JSON.stringify(item),
      });
    }
  }
  return found;
}

/** The whole capture file, as text: for "this word never appears" checks. */
export const capturedText = () => (existsSync(file()) ? readFileSync(file(), "utf8") : "");
