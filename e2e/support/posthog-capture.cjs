/* eslint-disable @typescript-eslint/no-require-imports -- a plain CommonJS file, loaded by `node --require` before the app starts */
// Loaded into the KEYED e2e server only (`NODE_OPTIONS=--require`, see playwright.config.ts). It stands in for PostHog: every request the
// app's server makes to PostHog's hosts (its own events through `posthog-node`, and the browser's, which `/ingest` forwards) is written to
// a file and answered 200, and nothing leaves the machine. Any other request goes on to the real `fetch`. The test reads the file.
const fs = require("node:fs");
const zlib = require("node:zlib");

const file = process.env.E2E_POSTHOG_CAPTURE_FILE;
const HOSTS = new Set(["us.i.posthog.com", "us-assets.i.posthog.com"]);
const original = globalThis.fetch;

// `instanceof` is not used: a body made inside Next's own sandbox can come from another realm, where it fails.
const tag = (value) => Object.prototype.toString.call(value);

function bodyText(body) {
  if (body === undefined || body === null) return "";
  let bytes;
  if (typeof body === "string") bytes = Buffer.from(body);
  else if (tag(body) === "[object ArrayBuffer]") bytes = Buffer.from(body);
  else if (ArrayBuffer.isView(body)) bytes = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  else return "[unreadable body " + tag(body) + "]";
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = zlib.gunzipSync(bytes);
  let text = bytes.toString("utf8");
  // The browser library can also send `data=<base64 of the JSON>`.
  if (text.startsWith("data=")) text = Buffer.from(decodeURIComponent(text.slice(5)), "base64").toString("utf8");
  return text;
}

if (file && original) {
  globalThis.fetch = async function capturedFetch(input, init) {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let host = "";
    try {
      host = new URL(url).host;
    } catch {
      // not a URL we can read: let the real fetch say so
    }
    if (!HOSTS.has(host)) return original.apply(this, arguments);
    let text = "";
    try {
      text = bodyText(init && init.body);
    } catch {
      text = "";
    }
    fs.appendFileSync(file, JSON.stringify({ url, method: (init && init.method) || "GET", text }) + "\n");
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
}
