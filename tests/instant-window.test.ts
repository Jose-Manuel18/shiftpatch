import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { auditLog, cancellations, credentials, emailLog } from "@/db/schema";
import { GET as auditList } from "@/app/api/audit-log/route";
import { GET as auditCsv } from "@/app/api/audit-log/export/route";
import { GET as cancellationList } from "@/app/api/cancellations/route";
import { GET as credentialList } from "@/app/api/credentials/route";
import { GET as emailList } from "@/app/api/emails/route";
import { call, callJson, type SeedUser } from "./api";

/**
 * A date window (`from`, `to`, `tz`) on the lists of moments: cancellations, the audit log and its export, the email log and
 * credentials (by upload time). `from` and `to` are days on the clock of `tz` (default UTC), both inclusive.
 *
 * Three rows each, with the moments  A 2026-11-29T20:00Z,  B 2026-11-30T02:00Z,  C 2026-12-01T10:00Z.
 * In America/Santo_Domingo (UTC-4) that is  A 11-29 16:00,  B 11-29 22:00,  C 12-01 06:00.
 */
const A = new Date("2026-11-29T20:00:00Z");
const B = new Date("2026-11-30T02:00:00Z");
const C = new Date("2026-12-01T10:00:00Z");
const DR = "America/Santo_Domingo";

type Body = Record<string, { id?: number | string; action?: string; subject?: string; shiftId?: string }[]>;

async function seed() {
  await db.insert(cancellations).values(
    [A, B, C].map((createdAt, i) => ({ shiftId: `shift-${i + 1}`, reason: "no-show" as const, previousNurseId: "nurse-1", agencyId: "agency-a", cancelledBy: "admin-1", createdAt })),
  );
  await db.insert(auditLog).values([A, B, C].map((createdAt, i) => ({ actorId: "admin-1", action: `win.${"abc"[i]}`, outcome: "ok" as const, target: "x", createdAt })));
  await db.insert(emailLog).values(
    [A, B, C].map((createdAt, i) => ({ recipientId: "nurse-2", recipientAddress: "a@example.com", kind: "shift-claimed" as const, subject: `win-${"abc"[i]}`, body: "b", shiftId: "shift-3", status: "held" as const, createdAt })),
  );
  // The seed has cred-1 and cred-2 (nurse-1's and nurse-2's); give them A and B and add one for C.
  await db.update(credentials).set({ createdAt: A }).where(eq(credentials.id, "cred-1"));
  await db.update(credentials).set({ createdAt: B }).where(eq(credentials.id, "cred-2"));
  await db.insert(credentials).values({ id: "cred-win-c", nurseId: "nurse-1", expiresOn: "2027-01-01", status: "approved", createdAt: C });
}

const cancels = async (query: string, as: SeedUser = "admin-1") => {
  const r = await callJson(cancellationList, "GET", `/api/cancellations${query}`, { as });
  return { ...r, got: r.status === 200 ? ((r.body as Body).cancellations.map((c) => c.shiftId) as string[]) : [] };
};
const audits = async (query: string) => {
  const r = await callJson(auditList, "GET", `/api/audit-log${query}`, { as: "admin-1" });
  return { ...r, got: r.status === 200 ? ((r.body as Body).entries.map((e) => e.action).filter((a) => a?.startsWith("win.")) as string[]).sort() : [] };
};
const mails = async (query: string) => {
  const r = await callJson(emailList, "GET", `/api/emails${query}`, { as: "admin-1" });
  return { ...r, got: r.status === 200 ? ((r.body as Body).emails.map((e) => e.subject) as string[]).sort() : [] };
};
const creds = async (query: string, as: SeedUser = "admin-1") => {
  const r = await callJson(credentialList, "GET", `/api/credentials${query}`, { as });
  return { ...r, got: r.status === 200 ? ((r.body as Body).credentials.map((c) => c.id) as string[]).sort() : [] };
};
const csv = async (query: string) => {
  const response = await call(auditCsv, "GET", `/api/audit-log/export${query}`, { as: "admin-1" });
  const text = response.status === 200 ? await response.text() : "";
  return { response, got: text.split("\r\n").filter((line) => line.includes(",win.")).map((line) => /,(win\.\w)/.exec(line)![1]).sort() };
};

describe("date window on lists of moments", () => {
  it("answers as before with no window, blanks, or an empty tz", async () => {
    await seed();
    expect((await cancels("")).got).toEqual(["shift-3", "shift-2", "shift-1"]);
    for (const query of ["?from=&to=", "?tz=", "?from=&to=&tz=%20"]) {
      expect((await cancels(query)).got).toEqual(["shift-3", "shift-2", "shift-1"]);
      expect((await audits(query)).got).toEqual(["win.a", "win.b", "win.c"]);
      expect((await mails(query)).got).toEqual(["win-a", "win-b", "win-c"]);
      expect((await csv(query)).got).toEqual(["win.a", "win.b", "win.c"]);
    }
    expect((await creds("")).got).toContain("cred-win-c");
  });

  it("filters every list, both ends inclusive, either end alone (UTC by default)", async () => {
    await seed();
    expect((await cancels("?from=2026-11-30&to=2026-11-30")).got).toEqual(["shift-2"]);
    expect((await cancels("?from=2026-11-30")).got).toEqual(["shift-3", "shift-2"]);
    expect((await cancels("?to=2026-11-29")).got).toEqual(["shift-1"]);
    expect((await cancels("?from=2026-11-29&to=2026-12-01")).got).toEqual(["shift-3", "shift-2", "shift-1"]);
    expect((await cancels("?from=2026-12-02")).got).toEqual([]);
    expect((await audits("?from=2026-11-30&to=2026-11-30")).got).toEqual(["win.b"]);
    expect((await mails("?from=2026-11-30&to=2026-11-30")).got).toEqual(["win-b"]);
    expect((await mails("?to=2026-11-29")).got).toEqual(["win-a"]);
    expect((await creds("?from=2026-11-30&to=2026-11-30")).got).toEqual(["cred-2"]);
    expect((await creds("?from=2026-12-01")).got).toEqual(["cred-win-c"]);
    expect((await csv("?from=2026-11-30&to=2026-11-30")).got).toEqual(["win.b"]);
    expect((await csv("?to=2026-11-29")).got).toEqual(["win.a"]);
  });

  it("counts only the rows in the window in X-Total-Count", async () => {
    await seed();
    expect((await cancels("?from=2026-11-30")).headers.get("X-Total-Count")).toBe("2");
    expect((await mails("?from=2026-11-30")).headers.get("X-Total-Count")).toBe("2");
  });

  it("reads the days on the clock of tz: 02:00Z on 11-30 is 11-29 in Santo Domingo", async () => {
    await seed();
    const day = `?from=2026-11-29&to=2026-11-29&tz=${DR}`;
    expect((await cancels(day)).got).toEqual(["shift-2", "shift-1"]);
    expect((await audits(day)).got).toEqual(["win.a", "win.b"]);
    expect((await mails(day)).got).toEqual(["win-a", "win-b"]);
    expect((await creds(day)).got).toEqual(["cred-1", "cred-2"]);
    expect((await csv(day)).got).toEqual(["win.a", "win.b"]);
    // the same day in UTC holds only A
    expect((await cancels("?from=2026-11-29&to=2026-11-29&tz=UTC")).got).toEqual(["shift-1"]);
    // and 11-30 in Santo Domingo holds nothing (B is the evening before, C is 12-01)
    expect((await cancels(`?from=2026-11-30&to=2026-11-30&tz=${DR}`)).got).toEqual([]);
    expect((await cancels(`?from=2026-12-01&tz=${DR}`)).got).toEqual(["shift-3"]);
  });

  it("keeps each role's scope under a window", async () => {
    await seed();
    expect((await cancels("?from=2026-11-29", "agency-b")).got).toEqual([]);
    expect((await cancels("?from=2026-11-29", "agency-a")).got).toEqual(["shift-3", "shift-2", "shift-1"]);
    expect((await cancels("?from=2026-11-29", "nurse-2")).got).toEqual([]);
    expect((await creds("?from=2026-11-29&nurseId=nurse-2", "nurse-1")).got).not.toContain("cred-2");
    expect((await creds("?from=2026-11-30&to=2026-11-30", "nurse-2")).got).toEqual(["cred-2"]);
    expect((await creds("?from=2026-11-30&to=2026-11-30", "nurse-1")).got).toEqual([]);
  });

  const BAD: [string, string][] = [
    ["?from=2026-02-30", "from: must be a date like 2026-11-26"],
    ["?to=tomorrow", "to: must be a date like 2026-11-26"],
    ["?from=2026-12-02&to=2026-12-01", "from: must not be after to"],
    ["?tz=Mars/Base", "tz: must be a time zone name like America/Santo_Domingo"],
    ["?tz=%3Bdrop%20table", "tz: must be a time zone name like America/Santo_Domingo"],
    [`?tz=${"a".repeat(65)}`, "tz: must be a time zone name like America/Santo_Domingo"],
  ];

  it("answers 400 { error } on a bad date, from after to, or an unknown zone", async () => {
    for (const [query, error] of BAD) {
      expect((await cancels(query)), query).toMatchObject({ status: 400, body: { error } });
      expect((await audits(query)), query).toMatchObject({ status: 400, body: { error } });
      expect((await mails(query)), query).toMatchObject({ status: 400, body: { error } });
      expect((await creds(query)), query).toMatchObject({ status: 400, body: { error } });
      const exported = await call(auditCsv, "GET", `/api/audit-log/export${query}`, { as: "admin-1" });
      expect(exported.status, query).toBe(400);
      expect(await exported.json()).toEqual({ error });
    }
  });

  it("keeps the order of checks: no token is 401 and a wrong role 403 before the window is read", async () => {
    expect((await callJson(auditList, "GET", "/api/audit-log?from=bad")).status).toBe(401);
    expect((await callJson(auditList, "GET", "/api/audit-log?from=bad", { as: "nurse-1" })).status).toBe(403);
  });
});
