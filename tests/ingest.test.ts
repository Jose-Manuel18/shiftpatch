import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST, PUT } from "@/app/ingest/[[...path]]/route";
import { MAX_INGEST_BYTES, readUpTo, upstreamFor, upstreamHeaders } from "@/lib/ingest";
import { call } from "./api";

type Fetch = typeof fetch;
let upstreamCalls: { url: string; init: RequestInit }[];

beforeEach(() => {
  upstreamCalls = [];
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test_not_a_real_project_key"); // analytics is on; "with analytics off" below turns it off
  vi.stubGlobal(
    "fetch",
    vi.fn<Fetch>(async (url, init) => {
      upstreamCalls.push({ url: String(url), init: init ?? {} });
      return new Response('{"status":1}', { status: 200, headers: { "content-type": "application/json", "set-cookie": "ph=1; Path=/" } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** The next call to PostHog gets this answer (and is still recorded). */
const answerOnce = (response: Response | Error) =>
  vi.mocked(fetch).mockImplementationOnce(async (url, init) => {
    upstreamCalls.push({ url: String(url), init: init ?? {} });
    if (response instanceof Error) throw response;
    return response;
  });

const ingest = (method: "GET" | "POST" | "PUT", path: string[], query = "", options: Parameters<typeof call>[3] = {}) => {
  // `PUT` is `methodNotAllowed`, which takes no arguments, so it is wrapped to look like the others.
  const handler = method === "GET" ? GET : method === "POST" ? POST : async () => PUT();
  return call(handler, method, `/ingest/${path.join("/")}${query}`, { ...options, params: { path } });
};

describe("upstreamFor: where each request may go", () => {
  const params = (text = "") => new URLSearchParams(text);

  it("sends capture requests to PostHog's ingestion host, whatever path form the library uses", () => {
    expect(upstreamFor("POST", ["i", "v0", "e"], params("compression=gzip-js&ip=0&_=1700000000000&ver=1.455.4"))).toEqual({
      kind: "capture",
      url: "https://us.i.posthog.com/i/v0/e/?compression=gzip-js&ip=0&_=1700000000000&ver=1.455.4",
    });
    expect(upstreamFor("POST", ["e"], params())?.url).toBe("https://us.i.posthog.com/e/");
    expect(upstreamFor("POST", ["batch"], params())?.url).toBe("https://us.i.posthog.com/batch/");
  });

  it("sends scripts to PostHog's asset host, one file name at a time", () => {
    expect(upstreamFor("GET", ["static", "array.js"], params())).toEqual({ kind: "static", url: "https://us-assets.i.posthog.com/static/array.js" });
  });

  it("drops every query key the library does not set, and any odd value", () => {
    const url = upstreamFor("POST", ["e"], params("compression=gzip-js&redirect=https://evil.example&token=x&ip=0&ver=a%20b"))?.url;
    expect(url).toBe("https://us.i.posthog.com/e/?compression=gzip-js&ip=0");
  });

  it("maps nothing else: no other path, no other method, no climbing out", () => {
    for (const [method, path] of [
      ["POST", ["flags"]],
      ["POST", ["api", "projects"]],
      ["POST", ["i", "v0", "e", "extra"]],
      ["GET", ["e"]],
      ["POST", ["static", "array.js"]],
      ["GET", ["static", "..", "api"]],
      ["GET", ["static", "a", "b.js"]],
      ["GET", ["static", ".hidden"]],
      ["GET", ["static", "a b.js"]],
      ["POST", [".."]],
      ["POST", ["e", ""]],
      ["PUT", ["e"]],
      ["POST", []],
    ] as const) {
      expect(upstreamFor(method, path, params()), `${method} /${path.join("/")}`).toBeUndefined();
    }
  });

  it("never builds a URL with a host the caller chose", () => {
    for (const path of [["e@evil.example"], ["//evil.example"], ["http:", "", "evil.example"], ["static", "@evil.example"], ["static", "evil.example:80"]]) {
      for (const method of ["GET", "POST"]) {
        const upstream = upstreamFor(method, path, params("ip=0"));
        if (upstream) expect(new URL(upstream.url).host).toMatch(/^(us\.i|us-assets\.i)\.posthog\.com$/);
      }
    }
  });
});

describe("upstreamHeaders: only what PostHog needs", () => {
  it("keeps the content type and the user agent, and drops the session cookie, the token and the visitor's address", () => {
    const headers = upstreamHeaders(
      new Headers({
        "content-type": "text/plain",
        "user-agent": "Mozilla/5.0",
        cookie: "__Host-shiftpatch_session=SECRETJWT; theme=dark",
        authorization: "Bearer SECRETBEARER",
        referer: "https://app.example/admin?q=Maria",
        origin: "https://app.example",
        "x-forwarded-for": "203.0.113.9",
        "x-real-ip": "203.0.113.9",
        "x-auth-mode": "cookie",
      }),
    );
    expect([...headers.keys()].sort()).toEqual(["content-type", "user-agent"]);
  });
});

describe("POST /ingest/*", () => {
  it("forwards the body to PostHog without the cookie, the token or the visitor's address", async () => {
    const response = await ingest("POST", ["i", "v0", "e"], "?compression=gzip-js&ip=0", {
      body: undefined,
      headers: {
        "content-type": "text/plain",
        cookie: "__Host-shiftpatch_session=SECRETJWT",
        authorization: "Bearer SECRETBEARER",
        "x-forwarded-for": "203.0.113.9",
        referer: "https://app.example/nurse?q=Maria",
      },
    });
    expect(response.status).toBe(200);
    expect(upstreamCalls).toHaveLength(1);
    const [{ url, init }] = upstreamCalls;
    expect(url).toBe("https://us.i.posthog.com/i/v0/e/?compression=gzip-js&ip=0");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual");
    const sent = new Headers(init.headers);
    expect([...sent.keys()].sort()).toEqual(["content-type"]);
  });

  it("answers with PostHog's status and type, never its cookies, and never lets the answer be cached", async () => {
    const response = await ingest("POST", ["e"]);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 1 });
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("passes PostHog's refusals through (a wrong key is a 401, not our problem)", async () => {
    answerOnce(new Response('{"type":"authentication_error"}', { status: 401, headers: { "content-type": "application/json" } }));
    expect((await ingest("POST", ["e"])).status).toBe(401);
  });

  it("answers 502 in the error shape when PostHog cannot be reached", async () => {
    answerOnce(new TypeError("fetch failed"));
    const response = await ingest("POST", ["e"]);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Analytics is not reachable" });
  });

  it("refuses a body over the limit before sending it anywhere", async () => {
    const big = "x".repeat(MAX_INGEST_BYTES + 1);
    const tooBig = await POST(new Request("http://localhost/ingest/e", { method: "POST", headers: { "content-type": "text/plain" }, body: big }), { params: Promise.resolve({ path: ["e"] }) });
    expect(tooBig.status).toBe(413);
    expect(await tooBig.json()).toEqual({ error: "Request too large" });
    expect(upstreamCalls).toHaveLength(0);
  });

  /** A body that arrives in 64 KB pieces with no declared length, counting how many pieces were asked for. */
  const endless = () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 1000) controller.close();
        else controller.enqueue(new Uint8Array(64 * 1024));
      },
    });
    return { stream, pulled: () => pulled };
  };

  it("stops reading a body with no declared length as soon as it passes the limit (B17)", async () => {
    const { stream, pulled } = endless();
    const request = new Request("http://localhost/ingest/e", { method: "POST", headers: { "content-type": "text/plain" }, body: stream, duplex: "half" } as RequestInit);
    expect(request.headers.get("content-length")).toBeNull();
    const tooBig = await POST(request, { params: Promise.resolve({ path: ["e"] }) });
    expect(tooBig.status).toBe(413);
    expect(await tooBig.json()).toEqual({ error: "Request too large" });
    expect(upstreamCalls).toHaveLength(0);
    // 512 KB is 8 pieces; the 9th passes the limit. The other 990 or so (62 MB) are never read.
    expect(pulled()).toBeLessThan(20);
  });

  it("readUpTo gives the bytes of a body under the limit, and of no body at all", async () => {
    const pieces = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("hello "));
        controller.enqueue(new TextEncoder().encode("world"));
        controller.close();
      },
    });
    expect(new TextDecoder().decode(await readUpTo(pieces, 11))).toBe("hello world");
    expect(await readUpTo(null, 10)).toEqual(new Uint8Array(0));
    expect(await readUpTo(new Blob(["12345678901"]).stream(), 10)).toBeUndefined();
  });

  it("is a 404 in the error shape for any path that is not on the list, and calls nobody", async () => {
    for (const path of [[], ["flags"], ["api", "me"], ["static", "array.js"]]) {
      const response = await ingest("POST", path);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "Not found" });
    }
    expect(upstreamCalls).toHaveLength(0);
  });
});

describe("GET and other methods on /ingest/*", () => {
  it("serves a script from the asset host, without the cookie, and lets it be cached", async () => {
    answerOnce(new Response("// js", { status: 200, headers: { "content-type": "text/javascript", "cache-control": "public, max-age=300" } }));
    const response = await ingest("GET", ["static", "array.js"], "", { headers: { cookie: "__Host-shiftpatch_session=SECRETJWT" } });
    expect(response.status).toBe(200);
    expect(upstreamCalls[0].url).toBe("https://us-assets.i.posthog.com/static/array.js");
    expect([...new Headers(upstreamCalls[0].init.headers).keys()]).toEqual([]);
    expect(response.headers.get("cache-control")).toBe("public, max-age=300");
    expect(await response.text()).toBe("// js");
  });

  it("a GET to a capture path is a 404, and a PUT is a 405", async () => {
    expect((await ingest("GET", ["e"])).status).toBe(404);
    const put = await ingest("PUT", ["e"]);
    expect(put.status).toBe(405);
    expect(await put.json()).toEqual({ error: "Method not allowed" });
    expect(upstreamCalls).toHaveLength(0);
  });
});

describe("with analytics off (no NEXT_PUBLIC_POSTHOG_KEY)", () => {
  it("the whole address is a 404 and nothing is forwarded to PostHog (B17)", async () => {
    for (const key of ["", "   "]) {
      vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", key);
      for (const [method, path] of [["POST", ["e"]], ["POST", ["i", "v0", "e"]], ["POST", ["batch"]], ["GET", ["static", "array.js"]]] as const) {
        const response = await ingest(method, [...path], "", { headers: { "content-type": "text/plain" } });
        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({ error: "Not found" });
      }
    }
    expect(upstreamCalls).toHaveLength(0);
  });

  it("other methods are still a 405", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
    expect((await ingest("PUT", ["e"])).status).toBe(405);
  });
});
