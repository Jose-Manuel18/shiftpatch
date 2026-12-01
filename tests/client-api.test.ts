import { describe, expect, it, vi } from "vitest";
import { ApiError, buildUrl, createApiClient, NETWORK_MESSAGE } from "@/lib/client/api";

type Call = { url: string; init: RequestInit };

function client(respond: (call: Call) => Response | Promise<Response>, onUnauthorized?: (error: ApiError) => void) {
  const calls: Call[] = [];
  const api = createApiClient({
    fetch: async (url, init) => {
      const call = { url, init: init ?? {} };
      calls.push(call);
      return respond(call);
    },
    onUnauthorized,
  });
  return { api, calls };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers });

describe("buildUrl", () => {
  it("leaves out empty values and encodes the rest", () => {
    expect(buildUrl("/api/shifts")).toBe("/api/shifts");
    expect(buildUrl("/api/shifts", { status: "open", q: "", sort: undefined, offset: 0, limit: 25, x: null })).toBe(
      "/api/shifts?status=open&offset=0&limit=25",
    );
    expect(buildUrl("/api/shifts", { q: "a b&c" })).toBe("/api/shifts?q=a+b%26c");
  });
});

describe("the API client", () => {
  it("sends the cookie, asks for JSON and does not cache", async () => {
    const { api, calls } = client(() => json({ id: "nurse-1", name: "Maria Lopez", role: "nurse" }));
    const result = await api.get<{ name: string }>("/api/me");
    expect(result.data.name).toBe("Maria Lopez");
    expect(calls[0].init).toMatchObject({ method: "GET", credentials: "same-origin", cache: "no-store" });
    expect(calls[0].init.headers).toMatchObject({ Accept: "application/json" });
    expect(calls[0].init.body).toBeUndefined();
  });

  it("sends an object body as JSON, and extra headers", async () => {
    const { api, calls } = client(() => json({ token: "t", user: { id: "u", name: "n", role: "nurse" } }));
    await api.post("/api/auth/login", { email: "a@b.c", password: "p" }, { headers: { "X-Auth-Mode": "cookie" } });
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toBe('{"email":"a@b.c","password":"p"}');
    expect(calls[0].init.headers).toMatchObject({ "Content-Type": "application/json", "X-Auth-Mode": "cookie" });
  });

  it("sends FormData as it is, with no JSON content type", async () => {
    const { api, calls } = client(() => json({}, 201));
    const form = new FormData();
    form.set("expiresOn", "2027-01-01");
    await api.post("/api/credentials", form);
    expect(calls[0].init.body).toBe(form);
    expect(calls[0].init.headers).not.toHaveProperty("Content-Type");
  });

  it("reads the total count from X-Total-Count", async () => {
    const { api } = client(() => json({ shifts: [] }, 200, { "X-Total-Count": "6002" }));
    expect((await api.get("/api/shifts")).total).toBe(6002);
    const { api: plain } = client(() => json({ shifts: [] }));
    expect((await plain.get("/api/shifts")).total).toBeUndefined();
  });

  it("answers a 204 with no data", async () => {
    const { api } = client(() => new Response(null, { status: 204 }));
    const result = await api.post("/api/auth/logout");
    expect(result.status).toBe(204);
    expect(result.data).toBeUndefined();
  });

  it("sends a DELETE with no body (F18)", async () => {
    const { api, calls } = client(() => new Response(null, { status: 204 }));
    const result = await api.delete("/api/shifts/shift-4");
    expect(calls[0].init.method).toBe("DELETE");
    expect(calls[0].init.body).toBeUndefined();
    expect(result.status).toBe(204);
  });

  it("throws the server's exact error text", async () => {
    const { api } = client(() => json({ error: "Credential expired, cannot claim shift" }, 403));
    const error = await api.post("/api/shifts/shift-1/claim").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, message: "Credential expired, cannot claim shift" });
  });

  it("keeps the Retry-After of a 429", async () => {
    const { api } = client(() => json({ error: "Too many failed logins, try again later" }, 429, { "Retry-After": "120" }));
    const error = await api.post("/api/auth/login", {}, { on401: "ignore" }).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 429, message: "Too many failed logins, try again later", retryAfter: 120 });
  });

  it("does not invent a message when the server's answer is not the error shape", async () => {
    const { api } = client(() => new Response("<html>Bad gateway</html>", { status: 502 }));
    const error = await api.get("/api/shifts").catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502, message: "The server answered with an error (502)." });
  });

  it("reports an unreadable success answer", async () => {
    const { api } = client(() => new Response("not json", { status: 200 }));
    await expect(api.get("/api/me")).rejects.toMatchObject({ message: "The server's answer could not be read." });
  });

  it("says so when no answer came, in the design's words, or in the caller's", async () => {
    const down = createApiClient({ fetch: () => Promise.reject(new TypeError("Failed to fetch")) });
    await expect(down.get("/api/shifts")).rejects.toMatchObject({ status: 0, message: NETWORK_MESSAGE });
    await expect(down.post("/api/auth/login", {}, { networkMessage: "Could not reach the server. Try again." })).rejects.toMatchObject({
      message: "Could not reach the server. Try again.",
    });
  });

  it("lets an abort through untouched", async () => {
    const aborted = createApiClient({ fetch: () => Promise.reject(new DOMException("Aborted", "AbortError")) });
    await expect(aborted.get("/api/shifts")).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("a 401", () => {
  it("calls the handler once with the server's message, and still throws", async () => {
    const onUnauthorized = vi.fn();
    const { api } = client(() => json({ error: "Not signed in" }, 401), onUnauthorized);
    await expect(api.get("/api/shifts")).rejects.toMatchObject({ status: 401, message: "Not signed in" });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onUnauthorized.mock.calls[0][0]).toMatchObject({ message: "Not signed in" });
  });

  it("is only an answer when the caller says to ignore it (login, session check)", async () => {
    const onUnauthorized = vi.fn();
    const { api } = client(() => json({ error: "Invalid email or password" }, 401), onUnauthorized);
    await expect(api.post("/api/auth/login", {}, { on401: "ignore" })).rejects.toMatchObject({ message: "Invalid email or password" });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("is replaceable after the client is made", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { api } = client(() => json({ error: "Not signed in" }, 401), first);
    api.setUnauthorizedHandler(second);
    await api.get("/api/me").catch(() => undefined);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("does not trigger on other refusals", async () => {
    const onUnauthorized = vi.fn();
    const { api } = client(() => json({ error: "Forbidden" }, 403), onUnauthorized);
    await api.get("/api/audit-log").catch(() => undefined);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
