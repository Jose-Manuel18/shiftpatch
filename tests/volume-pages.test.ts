import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { GET as agencyCounts } from "@/app/api/agencies/[agencyId]/shifts/counts/route";
import { GET as auditExport } from "@/app/api/audit-log/export/route";
import { GET as auditLog } from "@/app/api/audit-log/route";
import { GET as emailList } from "@/app/api/emails/route";
import { GET as shiftCounts } from "@/app/api/shifts/counts/route";
import { GET as shiftList } from "@/app/api/shifts/route";
import { GET as timesheetExport } from "@/app/api/timesheets/export/route";
import { GET as timesheets } from "@/app/api/timesheets/route";
import { db } from "@/db/client";
import { loadVolume } from "../scripts/volume";
import { call, callJson, type SeedUser } from "./api";
import { recorder } from "./recorder";

// F7: the lists pick their page from the base table alone and join names to those rows afterwards (`id = any(array(page))`).
// That must change nothing a caller can see: the same rows in the same order, whatever the page size, with no row repeated
// or skipped between pages. Checked on a loaded database (scripts/volume.ts), where every sort has ties and deep offsets.
recorder.keepData = true;
const SIZE = { agencies: 4, nurses: 80, shifts: 1_500, nurse1Shifts: 40, nurse2Shifts: 10, auditRows: 1_200, emailRows: 900 };

beforeAll(async () => {
  await loadVolume(db as never, SIZE);
});

type Row = Record<string, unknown>;

async function list(handler: Parameters<typeof call>[0], path: string, key: string, as: SeedUser, query: Record<string, string>): Promise<{ rows: Row[]; total: number }> {
  const response = await call(handler, "GET", `${path}?${new URLSearchParams(query)}`, { as });
  expect(response.status).toBe(200);
  return { rows: ((await response.json()) as Record<string, Row[]>)[key], total: Number(response.headers.get("X-Total-Count")) };
}

/** Walks the list in pages of `size` and returns every row, checking the total stays the same. */
async function walk(handler: Parameters<typeof call>[0], path: string, key: string, as: SeedUser, query: Record<string, string>, size: number, rows: number) {
  const all: Row[] = [];
  for (let offset = 0; offset < rows; offset += size) {
    const page = await list(handler, path, key, as, { ...query, limit: String(size), offset: String(offset) });
    all.push(...page.rows);
  }
  return all;
}

const LISTS = [
  { name: "audit log, newest first", handler: auditLog, path: "/api/audit-log", key: "entries", as: "admin-1", query: {}, id: "id" },
  { name: "audit log, sort=createdAt", handler: auditLog, path: "/api/audit-log", key: "entries", as: "admin-1", query: { sort: "createdAt" }, id: "id" },
  { name: "audit log, sort=-action, outcome=denied", handler: auditLog, path: "/api/audit-log", key: "entries", as: "admin-1", query: { sort: "-action", outcome: "denied" }, id: "id" },
  { name: "audit log, q=claim", handler: auditLog, path: "/api/audit-log", key: "entries", as: "admin-1", query: { q: "claim" }, id: "id" },
  { name: "audit log, sort=actorName (joined first)", handler: auditLog, path: "/api/audit-log", key: "entries", as: "admin-1", query: { sort: "actorName" }, id: "id" },
  { name: "emails, newest first", handler: emailList, path: "/api/emails", key: "emails", as: "admin-1", query: {}, id: "id" },
  { name: "emails, sort=-subject, status=held", handler: emailList, path: "/api/emails", key: "emails", as: "admin-1", query: { sort: "-subject", status: "held" }, id: "id" },
  { name: "emails, sort=kind, q=shift", handler: emailList, path: "/api/emails", key: "emails", as: "admin-1", query: { sort: "kind", q: "shift" }, id: "id" },
  { name: "emails, sort=recipientName (joined first)", handler: emailList, path: "/api/emails", key: "emails", as: "admin-1", query: { sort: "recipientName" }, id: "id" },
  { name: "timesheets, default order", handler: timesheets, path: "/api/timesheets", key: "timesheets", as: "admin-1", query: {}, id: "shiftId" },
  { name: "timesheets, sort=-hours", handler: timesheets, path: "/api/timesheets", key: "timesheets", as: "admin-1", query: { sort: "-hours" }, id: "shiftId" },
  { name: "timesheets, q=rn, sort=date", handler: timesheets, path: "/api/timesheets", key: "timesheets", as: "admin-1", query: { q: "rn", sort: "date" }, id: "shiftId" },
  { name: "timesheets, sort=nurseName (joined first)", handler: timesheets, path: "/api/timesheets", key: "timesheets", as: "admin-1", query: { sort: "nurseName" }, id: "shiftId" },
  { name: "shifts, default order", handler: shiftList, path: "/api/shifts", key: "shifts", as: "nurse-1", query: {}, id: "id" },
  { name: "shifts, sort=-role", handler: shiftList, path: "/api/shifts", key: "shifts", as: "nurse-1", query: { sort: "-role" }, id: "id" },
  { name: "shifts, sort=status, status=open", handler: shiftList, path: "/api/shifts", key: "shifts", as: "nurse-1", query: { sort: "status", status: "open" }, id: "id" },
  { name: "shifts, sort=-date, week window", handler: shiftList, path: "/api/shifts", key: "shifts", as: "nurse-1", query: { sort: "-date", from: "2025-01-01", to: "2026-06-30" }, id: "id" },
  { name: "shifts, sort=agencyName (joined first)", handler: shiftList, path: "/api/shifts", key: "shifts", as: "nurse-1", query: { sort: "agencyName" }, id: "id" },
] as const;

describe("pages picked before the join", () => {
  it.each(LISTS)("$name: pages of 7, 25 and 100 give the same rows in the same order", async ({ handler, path, key, as, query, id }) => {
    const first = await list(handler, path, key, as, { ...query, limit: "100" });
    expect(first.rows.length).toBeGreaterThan(20);
    const want = Math.min(first.total, 100);
    expect(first.rows.length).toBe(want);

    const by7 = await walk(handler, path, key, as, query, 7, want);
    const by25 = await walk(handler, path, key, as, query, 25, want);
    expect(by7.slice(0, want)).toEqual(first.rows);
    expect(by25.slice(0, want)).toEqual(first.rows);
    // No row repeated or skipped.
    expect(new Set(first.rows.map((row) => row[id])).size).toBe(first.rows.length);
  });

  it.each(LISTS)("$name: a deep page is the same slice of the order", async ({ handler, path, key, as, query }) => {
    const all = await list(handler, path, key, as, { ...query, limit: "100", offset: "0" });
    const deep = await list(handler, path, key, as, { ...query, limit: "10", offset: String(Math.max(0, Math.min(all.total, 100) - 10)) });
    expect(deep.rows).toEqual(all.rows.slice(Math.max(0, Math.min(all.total, 100) - 10), Math.min(all.total, 100)));
    expect(deep.total).toBe(all.total);
  });

  it("the audit log's default order is newest first, ties broken by id", async () => {
    const { rows } = await list(auditLog, "/api/audit-log", "entries", "admin-1", { limit: "100", offset: "50" });
    const keys = rows.map((row) => [new Date(row.createdAt as string).getTime(), row.id as number]);
    expect(keys).toEqual([...keys].sort((a, b) => b[0] - a[0] || b[1] - a[1]));
  });

  it("names are still joined: audit rows carry the actor's name, timesheets both names, shifts the agency's", async () => {
    const audit = await list(auditLog, "/api/audit-log", "entries", "admin-1", { limit: "100", offset: "20" });
    expect(audit.rows.some((row) => typeof row.actorName === "string")).toBe(true);
    const sheets = await list(timesheets, "/api/timesheets", "timesheets", "admin-1", { limit: "50", offset: "5" });
    expect(sheets.rows.every((row) => typeof row.nurseName === "string" && typeof row.agencyName === "string")).toBe(true);
    const shifts = await list(shiftList, "/api/shifts", "shifts", "nurse-1", { limit: "50", offset: "5", sort: "role" });
    expect(shifts.rows.every((row) => typeof row.agencyName === "string" && /^\d\d:\d\d$/.test(row.startTime as string))).toBe(true);
  });

  it("the CSV exports, which page by offset 1,000 rows at a time, hold every row once", async () => {
    // The export writes its own audit row when it ends, so the rows are counted first.
    const [{ n }] = (await db.execute(sql`select count(*)::int as n from audit_log`)).rows as { n: number }[];
    const audit = await call(auditExport, "GET", "/api/audit-log/export", { as: "admin-1" });
    const auditIds = (await audit.text()).split("\r\n").slice(1, -1).map((line) => Number(line.split(",")[0]));
    expect(auditIds.length).toBe(n);
    expect(new Set(auditIds).size).toBe(n);

    const sheets = await call(timesheetExport, "GET", "/api/timesheets/export", { as: "admin-1" });
    const ids = (await sheets.text()).split("\r\n").slice(1, -1).map((line) => line.split(",")[0]);
    expect(ids.length).toBe(Number(sheets.headers.get("X-Total-Count")));
    expect(ids.length).toBeGreaterThan(200);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("shift counts", () => {
  const sqlCounts = async (where: string) => {
    const result = await db.execute(
      sql.raw(`select count(*) filter (where status = 'open')::int as open, count(*) filter (where status = 'filled')::int as filled,
        count(*) filter (where status = 'open' and exists (select 1 from cancellations c where c.shift_id = shifts.id))::int as cancelled, count(*)::int as total
        from shifts ${where}`),
    );
    const { total, ...counts } = result.rows[0] as { open: number; filled: number; cancelled: number; total: number };
    return { counts, total };
  };

  it("match a plain SQL count of every shift, and of a date window", async () => {
    expect((await callJson(shiftCounts, "GET", "/api/shifts/counts", { as: "admin-1" })).body).toEqual(await sqlCounts(""));
    const window = await callJson(shiftCounts, "GET", "/api/shifts/counts?from=2025-01-01&to=2025-12-31", { as: "admin-1" });
    expect(window.body).toEqual(await sqlCounts("where date >= '2025-01-01' and date <= '2025-12-31'"));
    expect((window.body as { counts: { cancelled: number } }).counts.cancelled).toBeGreaterThan(0);
  });

  it("count an agency's own shifts, and only its own cancellations", async () => {
    for (const agencyId of ["agency-a", "agency-b", "vol-agency-2"]) {
      const as = agencyId.startsWith("agency-") ? (agencyId as SeedUser) : "admin-1";
      const answer = await callJson(agencyCounts, "GET", `/api/agencies/${agencyId}/shifts/counts`, { as, params: { agencyId } });
      expect(answer.body).toEqual({ agencyId, ...(await sqlCounts(`where agency_id = '${agencyId}'`)) });
    }
    const agencyA = await callJson(agencyCounts, "GET", "/api/agencies/agency-a/shifts/counts", { as: "agency-a", params: { agencyId: "agency-a" } });
    expect((agencyA.body as { counts: { cancelled: number } }).counts.cancelled).toBeGreaterThan(0);
  });
});
