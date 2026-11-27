// B7: opt-in HttpOnly cookie sign-in. The spec's header flow must stay exactly as it is.
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout, GET as logoutWithGet } from "@/app/api/auth/logout/route";
import { GET as me } from "@/app/api/me/route";
import { POST as cancel } from "@/app/api/shifts/[id]/cancel/route";
import { POST as claim } from "@/app/api/shifts/[id]/claim/route";
import { GET as listShifts } from "@/app/api/shifts/route";
import { db } from "@/db/client";
import { auditLog } from "@/db/schema";
import { call, callJson } from "./api";

const PASSWORD = "Trial2026!";
const MARIA = { email: "maria.lopez@example.com", password: PASSWORD };
const NURSE_1 = { id: "nurse-1", name: "Maria Lopez", role: "nurse" };
const COOKIE_MODE = { "x-auth-mode": "cookie" };
const SAME_ORIGIN = { origin: "http://test" };
const COOKIE_NAME = "__Host-shiftpatch_session";

const loginWith = (body: unknown, headers?: Record<string, string>) =>
  call(login, "POST", "/api/auth/login", { body, headers });
const setCookies = (response: Response) => response.headers.getSetCookie();
const deniedRows = () => db.select().from(auditLog).where(eq(auditLog.outcome, "denied"));
const claimShift = (id: string, options: Parameters<typeof call>[3]) =>
  callJson(claim, "POST", `/api/shifts/${id}/claim`, { ...options, params: { id } });

describe("login without the opt-in header (the spec's flow)", () => {
  it("answers exactly the spec's body, sets no cookie and adds no headers", async () => {
    const response = await loginWith(MARIA);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ token: expect.stringMatching(/^[\w-]+\.[\w-]+\.[\w-]+$/), user: NURSE_1 });
    expect(setCookies(response)).toEqual([]);
    expect(response.headers.has("set-cookie")).toBe(false);
    expect([...response.headers.keys()]).toEqual(["content-type"]);
  });

  it("ignores any other value of X-Auth-Mode", async () => {
    expect(setCookies(await loginWith(MARIA, { "x-auth-mode": "token" }))).toEqual([]);
  });
});

describe("login with X-Auth-Mode: cookie", () => {
  it("answers the same body and sets the session cookie with the exact flags", async () => {
    const response = await loginWith(MARIA, COOKIE_MODE);
    const body = (await response.json()) as { token: string };
    expect(response.status).toBe(200);
    expect(body).toEqual({ token: expect.stringMatching(/^[\w-]+\.[\w-]+\.[\w-]+$/), user: NURSE_1 });
    const cookies = setCookies(response);
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toBe(`${COOKIE_NAME}=${body.token}; Max-Age=43200; Path=/; HttpOnly; Secure; SameSite=Strict`);
  });

  it.each([
    ["a wrong password", { email: MARIA.email, password: "nope" }],
    ["an unknown email", { email: "nobody@example.com", password: PASSWORD }],
    ["a missing field", { email: MARIA.email }],
    ["an empty body", {}],
  ])("answers the same 401 and sets no cookie for %s", async (_case, body) => {
    const optIn = await loginWith(body, COOKIE_MODE);
    const plain = await loginWith(body);
    expect(optIn.status).toBe(401);
    expect(await optIn.json()).toEqual({ error: "Invalid email or password" });
    expect(setCookies(optIn)).toEqual([]);
    expect([...optIn.headers.entries()]).toEqual([...plain.headers.entries()]);
  });

  it("can be used as the cookie in the next request", async () => {
    const response = await loginWith(MARIA, COOKIE_MODE);
    const [pair] = setCookies(response)[0].split(";");
    const request = new Request("http://test/api/me", { headers: { cookie: pair } });
    expect(await (await me(request)).json()).toEqual(NURSE_1);
  });
});

describe("a request signed in by the cookie only", () => {
  it("GET /api/me answers who it is", async () => {
    expect(await callJson(me, "GET", "/api/me", { cookie: "nurse-1" })).toMatchObject({ status: 200, body: NURSE_1 });
  });

  it("GET /api/shifts lists the shifts, with no Origin needed", async () => {
    const { status, body } = await callJson(listShifts, "GET", "/api/shifts", { cookie: "nurse-1" });
    expect(status).toBe(200);
    expect((body as { shifts: unknown[] }).shifts).toHaveLength(3);
  });

  it("claims a shift (same-origin POST)", async () => {
    const { status, body } = await claimShift("shift-3", { cookie: "nurse-1", headers: SAME_ORIGIN });
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: "shift-3", status: "filled", claimedBy: "nurse-1" });
  });

  it("cancels a shift (same-origin POST)", async () => {
    const { status, body } = await callJson(cancel, "POST", "/api/shifts/shift-2/cancel", {
      cookie: "nurse-1",
      headers: SAME_ORIGIN,
      params: { id: "shift-2" },
      body: { reason: "advance" },
    });
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: "shift-2", status: "open", cancellation: { reason: "advance", previousNurseId: "nurse-1" } });
  });

  it("keeps the role rules: a nurse cookie cannot cancel another nurse's shift", async () => {
    const { status, body } = await callJson(cancel, "POST", "/api/shifts/shift-2/cancel", {
      cookie: "nurse-2",
      headers: SAME_ORIGIN,
      params: { id: "shift-2" },
      body: { reason: "advance" },
    });
    expect({ status, body }).toEqual({ status: 403, body: { error: "Forbidden" } });
  });

  it("answers 401 with a changed cookie", async () => {
    const good = await callJson(me, "GET", "/api/me", { cookie: "nurse-1" });
    expect(good.status).toBe(200);
    const token = (await (await loginWith(MARIA)).json()) as { token: string };
    const tampered = `${token.token.slice(0, -3)}${token.token.endsWith("aaa") ? "bbb" : "aaa"}`;
    expect(await callJson(me, "GET", "/api/me", { cookie: { raw: tampered } })).toMatchObject({
      status: 401,
      body: { error: "Not signed in" },
    });
  });

  it("answers 401 with an expired cookie", async () => {
    const { SignJWT } = await import("jose");
    const key = new TextEncoder().encode(process.env.JWT_SECRET);
    const expired = await new SignJWT({ name: "Maria Lopez", role: "nurse" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("nurse-1")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(key);
    expect((await callJson(me, "GET", "/api/me", { cookie: { raw: expired } })).status).toBe(401);
  });

  it("answers 401 with an empty cookie value", async () => {
    expect((await callJson(me, "GET", "/api/me", { cookie: { raw: "" } })).status).toBe(401);
  });

  it("ignores a cookie with another name", async () => {
    const request = new Request("http://test/api/me", { headers: { cookie: "session=abc" } });
    expect((await me(request)).status).toBe(401);
  });
});

describe("header and cookie together", () => {
  it("the header wins: its user answers, not the cookie's", async () => {
    expect(await callJson(me, "GET", "/api/me", { as: "agency-a", cookie: "nurse-1" })).toMatchObject({
      status: 200,
      body: { id: "agency-a" },
    });
  });

  it("a bad Authorization header with a good cookie is 401, never a fallback", async () => {
    const { status, body } = await callJson(me, "GET", "/api/me", {
      cookie: "nurse-1",
      headers: { authorization: "Bearer not-a-token" },
    });
    expect({ status, body }).toEqual({ status: 401, body: { error: "Not signed in" } });
  });

  it("the Origin check does not apply when the header signed the request in", async () => {
    const { status } = await claimShift("shift-3", { as: "nurse-1", cookie: "nurse-2", headers: { origin: "https://evil.example" } });
    expect(status).toBe(200);
  });
});

describe("cross-site protection for cookie requests", () => {
  it.each([
    ["a foreign Origin", { origin: "https://evil.example" }],
    ["a different port", { origin: "http://test:3000" }],
    ["the null Origin", { origin: "null" }],
    ["no Origin", {}],
  ])("POST with %s gets 403 and one denied audit row", async (_case, headers) => {
    const { status, body } = await claimShift("shift-3", { cookie: "nurse-1", headers });
    expect({ status, body }).toEqual({ status: 403, body: { error: "Forbidden" } });
    expect(await deniedRows()).toMatchObject([{ actorId: "nurse-1", action: "POST /api/shifts/shift-3/claim", outcome: "denied" }]);
    // The shift was not claimed.
    const list = await callJson(listShifts, "GET", "/api/shifts", { cookie: "nurse-1" });
    expect((list.body as { shifts: { id: string; status: string }[] }).shifts.find((s) => s.id === "shift-3")?.status).toBe("open");
  });

  it("checks Origin before the role: a wrong role and a foreign Origin is still one denied row", async () => {
    const { status } = await callJson(cancel, "POST", "/api/shifts/shift-2/cancel", {
      cookie: "nurse-2",
      headers: { origin: "https://evil.example" },
      params: { id: "shift-2" },
      body: { reason: "advance" },
    });
    expect(status).toBe(403);
    expect(await deniedRows()).toHaveLength(1);
  });

  it("a same-origin POST passes", async () => {
    expect((await claimShift("shift-3", { cookie: "nurse-1", headers: SAME_ORIGIN })).status).toBe(200);
    expect(await deniedRows()).toEqual([]);
  });

  it("accepts the host the request arrived on, as forwarded by a proxy", async () => {
    const headers = { origin: "https://shiftpatch.example", "x-forwarded-host": "shiftpatch.example", "x-forwarded-proto": "https" };
    expect((await claimShift("shift-3", { cookie: "nurse-1", headers })).status).toBe(200);
  });

  it("does not trust an Origin that only matches a spoofed forwarded host of another scheme", async () => {
    const headers = { origin: "https://evil.example", "x-forwarded-host": "shiftpatch.example", "x-forwarded-proto": "https" };
    expect((await claimShift("shift-3", { cookie: "nurse-1", headers })).status).toBe(403);
  });

  it("a header request with a foreign Origin is not affected", async () => {
    expect((await claimShift("shift-3", { as: "nurse-1", headers: { origin: "https://evil.example" } })).status).toBe(200);
    expect(await deniedRows()).toEqual([]);
  });

  it("a cookie GET without Origin works", async () => {
    expect((await callJson(me, "GET", "/api/me", { cookie: "nurse-1" })).status).toBe(200);
  });

  it("an unsigned request is 401 before any Origin check, with no audit row", async () => {
    const { status } = await claimShift("shift-3", { headers: { origin: "https://evil.example" } });
    expect(status).toBe(401);
    expect(await db.select().from(auditLog)).toEqual([]);
  });
});

describe("POST /api/auth/logout", () => {
  it("answers 204 with no body and expires the cookie (cookie sign-in)", async () => {
    const response = await call(logout, "POST", "/api/auth/logout", { cookie: "nurse-1", headers: SAME_ORIGIN });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(setCookies(response)).toEqual([`${COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`]);
  });

  it("also works for a header sign-in, and still expires the cookie", async () => {
    const response = await call(logout, "POST", "/api/auth/logout", { as: "nurse-1" });
    expect(response.status).toBe(204);
    expect(setCookies(response)).toHaveLength(1);
  });

  it("writes an auth.logout ok audit row", async () => {
    await call(logout, "POST", "/api/auth/logout", { as: "nurse-1" });
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "auth.logout"))).toMatchObject([
      { actorId: "nurse-1", outcome: "ok" },
    ]);
  });

  it("answers 401 without a sign-in and sets no cookie", async () => {
    const response = await call(logout, "POST", "/api/auth/logout");
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Not signed in" });
    expect(setCookies(response)).toEqual([]);
  });

  it("answers 403 for a cookie logout from another origin, and keeps the cookie", async () => {
    const response = await call(logout, "POST", "/api/auth/logout", { cookie: "nurse-1", headers: { origin: "https://evil.example" } });
    expect(response.status).toBe(403);
    expect(setCookies(response)).toEqual([]);
  });

  it("answers 405 for GET, in the error shape", async () => {
    expect(await callJson(async () => logoutWithGet(), "GET", "/api/auth/logout", { as: "nurse-1" })).toMatchObject({
      status: 405,
      body: { error: "Method not allowed" },
    });
  });
});
