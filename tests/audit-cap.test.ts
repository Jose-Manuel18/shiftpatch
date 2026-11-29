import { and, asc, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { GET as auditLogList } from "@/app/api/audit-log/route";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as oneShift } from "@/app/api/shifts/[id]/route";
import { POST as claimShift } from "@/app/api/shifts/[id]/claim/route";
import { db } from "@/db/client";
import { auditLog } from "@/db/schema";
import { AUDIT_PAUSED, MAX_REFUSALS_LOGGED } from "@/lib/audit";
import { callJson, type SeedUser } from "./api";

// B17 (security review, finding 5): one signed-in person who keeps asking for what they may not have must not be able to bury the
// audit log. Their refusals are logged up to 60 in any 15 minutes; the 60th row says the log is paused for them. Answers never change.

const FORBIDDEN = "GET /api/audit-log";
/** A refusal: only the admin may read the audit log, so anyone else gets 403 and (normally) a denied row. */
const refused = (as: SeedUser = "nurse-1") => callJson(auditLogList, "GET", "/api/audit-log", { as });
const refusedTimes = async (times: number, as: SeedUser = "nurse-1") => {
  for (let i = 0; i < times; i++) expect(await refused(as)).toMatchObject({ status: 403, body: { error: "Forbidden" } });
};
const deniedRows = (actorId: string) =>
  db.select().from(auditLog).where(and(eq(auditLog.actorId, actorId), eq(auditLog.outcome, "denied"))).orderBy(asc(auditLog.id));

describe("cap on one person's refused attempts in the audit log", () => {
  it("keeps the number: 60 rows per person in 15 minutes", () => {
    expect(MAX_REFUSALS_LOGGED).toBe(60);
  });

  it("logs 59 refusals, then one row saying the log is paused, then nothing, and every answer stays the same 403", async () => {
    await refusedTimes(MAX_REFUSALS_LOGGED + 25);
    const rows = await deniedRows("nurse-1");
    expect(rows).toHaveLength(MAX_REFUSALS_LOGGED);
    expect(rows.slice(0, -1).every((row) => row.action === FORBIDDEN && JSON.stringify(row.detail) === '{"reason":"Forbidden"}')).toBe(true);
    expect(rows.at(-1)).toMatchObject({
      actorId: "nurse-1",
      action: AUDIT_PAUSED,
      outcome: "denied",
      target: null,
      detail: { reason: "Too many refused attempts: no more are logged for this person for up to 15 minutes", limit: 60, action: FORBIDDEN },
    });
  });

  it("is per person: someone else's refusals are still logged", async () => {
    await refusedTimes(MAX_REFUSALS_LOGGED + 5);
    await refusedTimes(3, "agency-a");
    expect((await deniedRows("agency-a")).map((row) => row.action)).toEqual([FORBIDDEN, FORBIDDEN, FORBIDDEN]);
  });

  it("counts 400s and 404s in the same cap as 403s and 409s", async () => {
    for (let i = 0; i < MAX_REFUSALS_LOGGED - 1; i++) {
      expect((await callJson(oneShift, "GET", "/api/shifts/nope", { as: "nurse-1", params: { id: "nope" } })).status).toBe(404);
    }
    await refusedTimes(2);
    const rows = await deniedRows("nurse-1");
    expect(rows).toHaveLength(MAX_REFUSALS_LOGGED);
    expect(rows.at(-2)).toMatchObject({ action: "GET /api/shifts/nope", detail: { status: 404, reason: "Shift not found" } });
    expect(rows.at(-1)).toMatchObject({ action: AUDIT_PAUSED, detail: { action: FORBIDDEN } });
  });

  it("still logs every change while the refusals are paused", async () => {
    await refusedTimes(MAX_REFUSALS_LOGGED + 1);
    expect((await callJson(claimShift, "POST", "/api/shifts/shift-1/claim", { as: "nurse-1", params: { id: "shift-1" } })).status).toBe(200);
    const [claim] = await db.select().from(auditLog).where(eq(auditLog.action, "shift.claim"));
    expect(claim).toMatchObject({ actorId: "nurse-1", outcome: "ok", target: "shift-1" });
  });

  it("logs refusals again once the older ones are more than 15 minutes old", async () => {
    await refusedTimes(MAX_REFUSALS_LOGGED + 1);
    await db.update(auditLog).set({ createdAt: sql`now() - interval '15 minutes 1 second'` }).where(eq(auditLog.actorId, "nurse-1"));
    await refusedTimes(2);
    const rows = await deniedRows("nurse-1");
    expect(rows).toHaveLength(MAX_REFUSALS_LOGGED + 2);
    expect(rows.slice(-2).map((row) => row.action)).toEqual([FORBIDDEN, FORBIDDEN]);
  });

  it("does not count failed logins, so a stranger guessing at a password cannot hide that person's refusals", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await callJson(login, "POST", "/api/auth/login", { body: { email: "maria.lopez@example.com", password: "wrong" } })).status).toBe(401);
    }
    await refusedTimes(MAX_REFUSALS_LOGGED - 1);
    const rows = await deniedRows("nurse-1");
    expect(rows).toHaveLength(5 + MAX_REFUSALS_LOGGED - 1);
    expect(rows.some((row) => row.action === AUDIT_PAUSED)).toBe(false);
    await refusedTimes(1);
    expect((await deniedRows("nurse-1")).at(-1)?.action).toBe(AUDIT_PAUSED);
  });
});
