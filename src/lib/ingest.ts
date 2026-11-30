// The analytics proxy (`/ingest`): what it may forward, to where, and with what. The browser sends PostHog events to our own
// address (so the Content-Security-Policy can stay at `connect-src 'self'`, and blockers that match PostHog's host do not drop
// them). A plain Next rewrite would also forward the session cookie and the `Authorization` header to PostHog, so this is a route
// that builds the upstream request itself: fixed hosts, a short list of paths and query keys, and only the headers PostHog needs.

/** PostHog's US servers. Fixed text: nothing the caller sends can change the host. */
export const POSTHOG_INGEST_HOST = "https://us.i.posthog.com";
export const POSTHOG_ASSETS_HOST = "https://us-assets.i.posthog.com";

/** The capture endpoints the browser library uses (event, event batch). Everything else under `/ingest` is a 404. */
const CAPTURE_PATHS: readonly string[] = ["i/v0/e", "e", "batch"];
/** The query keys the library sets on a capture request. Any other key is dropped. */
const QUERY_KEYS: readonly string[] = ["compression", "ip", "_", "ver", "retry_count"];
const SAFE_VALUE = /^[A-Za-z0-9._-]{1,32}$/;
const SAFE_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** A capture request is a few events. A body above this is refused before it is read in full. */
export const MAX_INGEST_BYTES = 512 * 1024;

/**
 * Reads a request body, giving up as soon as it passes `max` bytes: the rest is never read, and the stream is cancelled.
 * Returns the bytes, or undefined when the body is over the limit. No body at all is zero bytes.
 */
export async function readUpTo(stream: ReadableStream<Uint8Array> | null, max: number): Promise<Uint8Array<ArrayBuffer> | undefined> {
  if (!stream) return new Uint8Array(0);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export type Upstream = { url: string; kind: "capture" | "static" };

/**
 * The PostHog address a request maps to, or undefined when it maps to nothing: a wrong method, a path that is not on the list, a
 * file name with anything odd in it. `segments` are the path parts after `/ingest`, already split and decoded.
 */
export function upstreamFor(method: string, segments: readonly string[], search: URLSearchParams): Upstream | undefined {
  if (segments.some((part) => part === "" || part === "." || part === "..")) return undefined;

  if (method === "POST" && CAPTURE_PATHS.includes(segments.join("/"))) {
    const query = new URLSearchParams();
    for (const key of QUERY_KEYS) {
      const value = search.get(key);
      if (value !== null && SAFE_VALUE.test(value)) query.set(key, value);
    }
    const text = query.toString();
    // PostHog's own SDKs end these paths with a slash.
    return { kind: "capture", url: `${POSTHOG_INGEST_HOST}/${segments.join("/")}/${text ? `?${text}` : ""}` };
  }

  if (method === "GET" && segments.length === 2 && segments[0] === "static" && SAFE_FILE.test(segments[1])) {
    return { kind: "static", url: `${POSTHOG_ASSETS_HOST}/static/${segments[1]}` };
  }
  return undefined;
}

/**
 * The only request headers that go to PostHog. Never the cookie, the `Authorization` header, the referrer, the origin or the
 * address of the visitor (`X-Forwarded-For`): none of them is PostHog's business.
 */
export function upstreamHeaders(incoming: Headers): Headers {
  const headers = new Headers();
  for (const name of ["content-type", "user-agent"]) {
    const value = incoming.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}
