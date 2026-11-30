import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { db } from "@/db/client";
import { auditLog, loginAttempts } from "@/db/schema";
import { MAX_FAILURES_PER_EMAIL, MAX_FAILURES_PER_IP, WINDOW_MS } from "@/lib/login-limit";
import { callJson } from "./api";

// B6 / D2: failed logins only, 20 per IP + email and 100 per IP, in a 15 minute window.
const PASSWORD = "Trial2026!";
const MARIA = "maria.lopez@example.com";
const JAMES = "james.cook@example.com";
const HOME = "203.0.113.7";
const ELSEWHERE = "198.51.100.23";
const LIMITED = { error: "Too many failed logins, try again later" };

const attempt = (email: string, password: string, ip: string | null = HOME) =>
  callJson(login, "POST", "/api/auth/login", {
    body: { email, password },
    headers: ip === null ? {} : { "x-real-ip": ip },
  });
const fail = (email = MARIA, ip: string | null = HOME) => attempt(email, "wrong-password", ip);
const failTimes = async (times: number, email = MARIA, ip: string | null = HOME) => {
  for (let i = 0; i < times; i++) expect((await fail(email, ip)).status).toBe(401);
};

// Each test logs in 20 to 120 times, and every login runs a real scrypt check (about 100 ms at the B16 cost),
// so the default 5 second timeout is too short on a CI runner.
describe("login attempt limit", { timeout: 60_000 }, () => {
  it("keeps the owner-approved numbers", () => {
    expect([MAX_FAILURES_PER_EMAIL, MAX_FAILURES_PER_IP, WINDOW_MS]).toEqual([20, 100, 15 * 60_000]);
  });

  it("answers 401 for 20 wrong passwords, then 429 with Retry-After for the 21st", async () => {
    await failTimes(20);
    const limited = await fail();
    expect(limited).toMatchObject({ status: 429, body: LIMITED });
    expect(limited.headers.get("retry-after")).toBe("900");
  });

  it("counts down Retry-After in whole seconds", async () => {
    await failTimes(20);
    vi.setSystemTime(new Date("2026-11-26T12:05:30.400Z"));
    expect((await fail()).headers.get("retry-after")).toBe("570"); // 15:00 minus 5:30.4, rounded up
  });

  it("refuses even the correct password once limited", async () => {
    await failTimes(20);
    expect(await attempt(MARIA, PASSWORD)).toMatchObject({ status: 429, body: LIMITED });
  });

  it("does not let an attacker lock a user out from another address", async () => {
    await failTimes(20);
    expect((await fail()).status).toBe(429);
    expect(await attempt(MARIA, PASSWORD, ELSEWHERE)).toMatchObject({ status: 200 });
  });

  it("does not limit another email from the same address", async () => {
    await failTimes(20);
    expect((await fail(MARIA)).status).toBe(429);
    expect((await fail(JAMES)).status).toBe(401);
    expect((await attempt(JAMES, PASSWORD)).status).toBe(200);
  });

  it("limits an address that fails on 100 emails in all, whichever emails they are", async () => {
    // 5 emails x 20 failures stays under the per-email cap of 20 but adds up to the per-address cap of 100.
    for (const email of [MARIA, JAMES, "alex.kim@example.com", "admin@metrocare.example", "nobody@example.com"]) {
      await failTimes(20, email);
    }
    expect(await attempt("someone-else@example.com", "x")).toMatchObject({ status: 429, body: LIMITED });
    expect(await attempt(MARIA, PASSWORD, ELSEWHERE)).toMatchObject({ status: 200 });
  }, 60_000);

  it("never blocks 50 correct logins in a row, from one address, for one or several users", async () => {
    for (let i = 0; i < 50; i++) {
      expect((await attempt(i % 2 ? MARIA : JAMES, PASSWORD)).status).toBe(200);
    }
    expect(await db.select().from(loginAttempts)).toEqual([]);
  }, 60_000);

  it("does not count correct logins, so they never add to a failure count", async () => {
    await failTimes(19);
    for (let i = 0; i < 5; i++) expect((await attempt(MARIA, PASSWORD)).status).toBe(200);
    expect((await fail()).status).toBe(401);
  });

  it("clears that email's count on a correct login", async () => {
    await failTimes(19);
    expect((await attempt(MARIA, PASSWORD)).status).toBe(200);
    await failTimes(19);
    expect((await fail()).status).toBe(401); // the 20th since the clear; the 21st would be limited
    expect((await fail()).status).toBe(429);
  });

  it("lets people log in again after 15 minutes", async () => {
    await failTimes(20);
    expect((await fail()).status).toBe(429);
    vi.setSystemTime(new Date(Date.now() + WINDOW_MS - 1_000));
    expect((await attempt(MARIA, PASSWORD)).status).toBe(429);
    vi.setSystemTime(new Date(Date.now() + 1_000));
    expect((await attempt(MARIA, PASSWORD)).status).toBe(200);
    // A fresh window: it takes 20 new failures to be limited again.
    await failTimes(20);
    expect((await fail()).status).toBe(429);
  });

  it("limits an unknown email exactly like a known one", async () => {
    await failTimes(20, "nobody@example.com");
    const limited = await fail("nobody@example.com");
    expect(limited).toMatchObject({ status: 429, body: LIMITED });
    expect(limited.headers.get("retry-after")).toBe("900");
  });

  it("treats a missing field and different letter case as the same failures", async () => {
    for (let i = 0; i < 10; i++) {
      expect((await callJson(login, "POST", "/api/auth/login", { body: { email: MARIA }, headers: { "x-real-ip": HOME } })).status).toBe(401);
      expect((await fail(`  ${MARIA.toUpperCase()} `)).status).toBe(401);
    }
    expect((await fail())).toMatchObject({ status: 429 });
  });

  it("takes the address from x-real-ip, then the first x-forwarded-for entry", async () => {
    const forwarded = (ip: string) => ({ "x-forwarded-for": `${ip}, 10.0.0.1` });
    const failFrom = (headers: Record<string, string>) =>
      callJson(login, "POST", "/api/auth/login", { body: { email: MARIA, password: "no" }, headers });
    for (let i = 0; i < 20; i++) await failFrom(forwarded(HOME));
    expect((await failFrom(forwarded(HOME))).status).toBe(429);
    expect((await failFrom({ "x-real-ip": HOME })).status).toBe(429); // same address either way
    expect((await failFrom({ ...forwarded(ELSEWHERE), "x-real-ip": HOME })).status).toBe(429); // x-real-ip wins
    expect((await failFrom(forwarded(ELSEWHERE))).status).toBe(401);
  });

  it("still limits when no address header comes at all", async () => {
    await failTimes(20, MARIA, null);
    expect((await fail(MARIA, null)).status).toBe(429);
  });

  const rateLimitedRows = async () =>
    (await db.select().from(auditLog).where(eq(auditLog.outcome, "denied")).orderBy(auditLog.id)).filter((row) => JSON.stringify(row.detail) === '{"reason":"rate-limited"}');

  it("writes one audit row for a block, not one per refusal, with no typed email and no address in the database (B17)", async () => {
    await failTimes(20, "typed-by-mistake@example.com");
    for (let i = 0; i < 30; i++) expect((await fail("typed-by-mistake@example.com")).status).toBe(429);
    const refused = await db.select().from(auditLog).where(eq(auditLog.outcome, "denied")).orderBy(auditLog.id);
    expect(refused).toHaveLength(21); // 20 failed logins, then one row for the 30 refusals
    expect(refused.slice(20).map(({ actorId, action, target, detail }) => ({ actorId, action, target, detail }))).toEqual([
      { actorId: null, action: "auth.login", target: null, detail: { reason: "rate-limited" } },
    ]);
    const everything = JSON.stringify([refused, await db.select().from(loginAttempts)]);
    expect(everything).not.toContain("typed-by-mistake");
    expect(everything).not.toContain(HOME);
    expect(everything).not.toContain("example.com");
  });

  it("names the user on the audit row only when the email belongs to a real user", async () => {
    await failTimes(20);
    await attempt(MARIA, PASSWORD);
    const [row] = await db.select().from(auditLog).where(eq(auditLog.outcome, "denied")).orderBy(auditLog.id).limit(1).offset(20);
    expect(row).toMatchObject({ actorId: "nurse-1", action: "auth.login", detail: { reason: "rate-limited" } });
  });

  it("logs the next block again, after the 15 minutes are over and the limit is reached once more", async () => {
    await failTimes(20);
    for (let i = 0; i < 3; i++) expect((await fail()).status).toBe(429);
    expect(await rateLimitedRows()).toHaveLength(1);
    vi.setSystemTime(new Date(Date.now() + WINDOW_MS + 1_000));
    await failTimes(20);
    for (let i = 0; i < 3; i++) expect((await fail()).status).toBe(429);
    expect(await rateLimitedRows()).toHaveLength(2);
  });

  it("logs one row for each counter that gets blocked: the email's, then the whole address's", async () => {
    const others = [JAMES, "alex.kim@example.com", "admin@metrocare.example", "nobody@example.com"];
    await failTimes(20);
    for (let i = 0; i < 3; i++) expect((await fail()).status).toBe(429); // Maria's email is blocked: one row
    expect(await rateLimitedRows()).toHaveLength(1);
    for (const email of others) await failTimes(20, email); // 100 failures from the address in all
    for (let i = 0; i < 3; i++) expect((await fail("someone-else@example.com")).status).toBe(429); // the address is blocked: one more row
    for (let i = 0; i < 3; i++) expect((await fail()).status).toBe(429); // Maria's block already has its row
    expect(await rateLimitedRows()).toHaveLength(2);
    // Each counter over its limit gets one row, so one address writes at most 6 in a window: its 5 emails and itself.
    for (let i = 0; i < 3; i++) expect((await fail(JAMES)).status).toBe(429);
    expect(await rateLimitedRows()).toHaveLength(3);
  });

  it("stores two hashed counters per failed login and never the email or the address", async () => {
    await fail();
    const rows = await db.select().from(loginAttempts);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.key).toMatch(/^[0-9a-f]{64}$/);
      expect(row.count).toBe(1);
    }
  });

  it("deletes expired counters along the way", async () => {
    await fail("one@example.com");
    await fail("two@example.com");
    expect(await db.select().from(loginAttempts)).toHaveLength(3); // two pairs and the address
    vi.setSystemTime(new Date(Date.now() + WINDOW_MS + 1_000));
    await fail("three@example.com");
    expect(await db.select().from(loginAttempts)).toHaveLength(2); // only the new pair and address are left
  });
});
