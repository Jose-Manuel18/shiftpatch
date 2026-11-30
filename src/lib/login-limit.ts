import { createHmac } from "node:crypto";
import { and, eq, gt, gte, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { loginAttempts } from "@/db/schema";

// Limit on FAILED logins only (task B6, decision D2: "yes, rate limits, but a generous one"). A correct login never
// counts and clears its own pair's counter, so scripted logins with the right password are never blocked.
// Counters live in the `login_attempts` table, so they work on serverless with no shared memory and no new service.

/** Failures from one address for one email, per window. */
export const MAX_FAILURES_PER_EMAIL = 20;
/** Failures from one address across all emails, per window. */
export const MAX_FAILURES_PER_IP = 100;
/** A fixed window: the count restarts 15 minutes after the first failure. */
export const WINDOW_MS = 15 * 60_000;

export type LoginKeys = { pair: string; ip: string };

/** The caller's address on Vercel: `x-real-ip`, else the first `x-forwarded-for` entry, else a shared "unknown". */
export function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return real || forwarded || "unknown";
}

/** HMAC keys, so the table never holds a raw email or address. `email` arrives trimmed and lowercased. */
export function loginKeys(request: Request, email: string): LoginKeys {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("JWT_SECRET must be set to at least 32 characters");
  const ip = clientIp(request);
  const hmac = (label: string, value: string) => createHmac("sha256", secret).update(`login-limit:${label}:${value}`).digest("hex");
  return { pair: hmac("ip+email", `${ip}\n${email}`), ip: hmac("ip", ip) };
}

/**
 * Seconds until the caller may try again, or `undefined` when under both limits. One read per login, known email or not,
 * so the limit tells an attacker nothing about which emails exist.
 */
export async function loginRetryAfter({ pair, ip }: LoginKeys): Promise<number | undefined> {
  const now = Date.now();
  const rows = await db.select().from(loginAttempts).where(inArray(loginAttempts.key, [pair, ip]));
  let retryAfter: number | undefined;
  for (const row of rows) {
    const max = row.key === pair ? MAX_FAILURES_PER_EMAIL : MAX_FAILURES_PER_IP;
    const windowEnd = row.windowStart.getTime() + WINDOW_MS;
    if (row.count < max || windowEnd <= now) continue;
    retryAfter = Math.max(retryAfter ?? 1, Math.ceil((windowEnd - now) / 1000));
  }
  return retryAfter;
}

/**
 * Counts one failed login: one atomic statement that upserts both counters (a counter past its window restarts at 1)
 * and deletes a few expired ones. The same statement for a wrong email and a wrong password. The clock is JS, not
 * Postgres `now()`, so tests can move it.
 */
export async function recordLoginFailure({ pair, ip }: LoginKeys): Promise<void> {
  const now = new Date();
  const nowSql = sql`${now.toISOString()}::timestamptz`;
  const cutoff = sql`${new Date(now.getTime() - WINDOW_MS).toISOString()}::timestamptz`;
  await db.execute(sql`
    with purge as (
      delete from login_attempts where key in (
        select key from login_attempts where window_start <= ${cutoff} and key not in (${pair}, ${ip})
        order by key limit 50 for update skip locked
      )
    )
    insert into login_attempts (key, window_start, count) values (${pair}, ${nowSql}, 1), (${ip}, ${nowSql}, 1)
    on conflict (key) do update set
      count = case when login_attempts.window_start <= ${cutoff} then 1 else login_attempts.count + 1 end,
      block_logged = case when login_attempts.window_start <= ${cutoff} then false else login_attempts.block_logged end,
      window_start = case when login_attempts.window_start <= ${cutoff} then excluded.window_start else login_attempts.window_start end
  `);
}

/**
 * True for the first refused login of a block, false for every later one in the same window (B17): the refusals after the
 * first would only repeat the same audit row, as many times as a stranger cares to ask. It marks the counters that are over
 * their limit, in one statement, so two refusals at the same moment cannot both be "the first". A counter that restarts its
 * window is unmarked (`recordLoginFailure`), so the next block is logged again. The same one write for a known and an
 * unknown email.
 */
export async function firstRefusalOfBlock({ pair, ip }: LoginKeys): Promise<boolean> {
  const marked = await db
    .update(loginAttempts)
    .set({ blockLogged: true })
    .where(
      and(
        eq(loginAttempts.blockLogged, false),
        gt(loginAttempts.windowStart, new Date(Date.now() - WINDOW_MS)),
        or(
          and(eq(loginAttempts.key, pair), gte(loginAttempts.count, MAX_FAILURES_PER_EMAIL)),
          and(eq(loginAttempts.key, ip), gte(loginAttempts.count, MAX_FAILURES_PER_IP)),
        ),
      ),
    )
    .returning({ key: loginAttempts.key });
  return marked.length > 0;
}

/** A correct login clears that address and email's count. The address-wide count stays: only failures add to it. */
export async function clearLoginFailures({ pair }: LoginKeys): Promise<void> {
  await db.delete(loginAttempts).where(eq(loginAttempts.key, pair));
}
