import { desc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { auditLog } from "@/db/schema";
import { GET as agencyCounts } from "@/app/api/agencies/[agencyId]/shifts/counts/route";
import { GET as agencyShifts } from "@/app/api/agencies/[agencyId]/shifts/route";
import { GET as allCounts } from "@/app/api/shifts/counts/route";
import { GET as shiftList } from "@/app/api/shifts/route";
import { GET as timesheetExport } from "@/app/api/timesheets/export/route";
import { GET as timesheetList } from "@/app/api/timesheets/route";
import { call, callJson, type SeedUser } from "./api";

/**
 * B15: `from` and `to` (YYYY-MM-DD, both inclusive, either alone) on the shift lists, the shift counts, the timesheet
 * list and its export. They filter on the shift's `date`, the day it starts.
 *
 * The seed has shift-1 (2026-10-02), shift-2 (10-03, filled by nurse-1) and shift-3 (10-04). Added here, today being 2026-11-26:
 *   shift-4  agency-a  2026-10-31  19:00 to 07:00  filled by nurse-2  (a night shift that ends on 11-01)
 *   shift-5  agency-a  2026-11-01  07:00 to 19:00  open
 *   shift-6  agency-b  2026-11-01  08:00 to 08:00  filled by nurse-2  (24 hours, ends on 11-02)
 *   shift-7  agency-b  2026-11-26  07:00 to 19:00  filled by nurse-1  (today)
 *   shift-8  agency-a  2026-11-27  07:00 to 19:00  filled by nurse-1  (tomorrow: not on any timesheet)
 */
async function addShifts() {
  await db.execute(`insert into shifts (id, agency_id, role, date, start_time, end_time, status, claimed_by) values
    ('shift-4', 'agency-a', 'RN',  '2026-10-31', '19:00', '07:00', 'filled', 'nurse-2'),
    ('shift-5', 'agency-a', 'LPN', '2026-11-01', '07:00', '19:00', 'open',   null),
    ('shift-6', 'agency-b', 'RN',  '2026-11-01', '08:00', '08:00', 'filled', 'nurse-2'),
    ('shift-7', 'agency-b', 'RN',  '2026-11-26', '07:00', '19:00', 'filled', 'nurse-1'),
    ('shift-8', 'agency-a', 'LPN', '2026-11-27', '07:00', '19:00', 'filled', 'nurse-1')`);
}

type Body = Record<string, unknown>;
const ids = (body: unknown, key: string) => ((body as Body)[key] as { id?: string; shiftId?: string }[]).map((row) => row.id ?? row.shiftId);

const shifts = (query: string, as: SeedUser | null = "admin-1") => callJson(shiftList, "GET", `/api/shifts${query}`, { as: as ?? undefined });
const agency = (agencyId: string, query: string, as: SeedUser | null = "admin-1") =>
  callJson(agencyShifts, "GET", `/api/agencies/${agencyId}/shifts${query}`, { as: as ?? undefined, params: { agencyId } });
const counts = (query: string, as: SeedUser | null = "admin-1") => callJson(allCounts, "GET", `/api/shifts/counts${query}`, { as: as ?? undefined });
const agencyCount = (agencyId: string, query: string, as: SeedUser | null = "admin-1") =>
  callJson(agencyCounts, "GET", `/api/agencies/${agencyId}/shifts/counts${query}`, { as: as ?? undefined, params: { agencyId } });
const sheets = (query: string, as: SeedUser | null = "admin-1") => callJson(timesheetList, "GET", `/api/timesheets${query}`, { as: as ?? undefined });
const exported = async (query: string, as: SeedUser | null = "admin-1") => {
  const response = await call(timesheetExport, "GET", `/api/timesheets/export${query}`, { as: as ?? undefined });
  const text = response.status === 200 ? await response.text() : "";
  const rows = text ? text.split("\r\n").slice(1, -1).map((line) => line.split(",")[0]) : [];
  return { response, rows };
};

// What each bad value says. The message names the parameter, as the other query errors do.
const BAD_FORMAT = (name: string) => `${name}: must be a date like 2026-11-26`;
const BAD_DATES: [string, string][] = [
  ["?from=2026-02-30", BAD_FORMAT("from")], // not a real day
  ["?to=2026-13-01", BAD_FORMAT("to")], // not a real month
  ["?from=2025-02-29", BAD_FORMAT("from")], // not a leap year
  ["?from=2026-1-1", BAD_FORMAT("from")],
  ["?from=26-11-01", BAD_FORMAT("from")],
  ["?to=11/01/2026", BAD_FORMAT("to")],
  ["?to=tomorrow", BAD_FORMAT("to")],
  ["?from=2026-11-01T00:00:00Z", BAD_FORMAT("from")],
  ["?from=0000-01-01", BAD_FORMAT("from")],
  ["?from=2026-11-02&to=2026-11-01", "from: must not be after to"],
];

describe("B15 date window: GET /api/shifts", () => {
  it("answers exactly as before with no window, an empty one, or blanks", async () => {
    const plain = await shifts("");
    expect(plain.status).toBe(200);
    expect(ids(plain.body, "shifts")).toEqual(["shift-1", "shift-2", "shift-3"]);
    for (const query of ["?from=&to=", "?from=", "?to=", "?from=%20&to=%20"]) {
      const same = await shifts(query);
      expect(same.body).toEqual(plain.body);
      expect(same.headers.get("X-Total-Count")).toBe("3");
    }
  });

  it("keeps the spec's exact shape inside a window", async () => {
    expect((await shifts("?from=2026-10-03&to=2026-10-03")).body).toEqual({
      shifts: [
        { id: "shift-2", agencyId: "agency-a", agencyName: "Sunrise Health Staffing", role: "LPN", date: "2026-10-03", startTime: "07:00", endTime: "19:00", status: "filled", claimedBy: "nurse-1" },
      ],
    });
  });

  describe("with more shifts", () => {
    it("`from` alone, `to` alone, both, and a single day, all inclusive", async () => {
      await addShifts();
      expect(ids((await shifts("?from=2026-11-01")).body, "shifts")).toEqual(["shift-5", "shift-6", "shift-7", "shift-8"]);
      expect(ids((await shifts("?to=2026-10-04")).body, "shifts")).toEqual(["shift-1", "shift-2", "shift-3"]);
      expect(ids((await shifts("?from=2026-10-31&to=2026-11-01")).body, "shifts")).toEqual(["shift-4", "shift-5", "shift-6"]);
      expect(ids((await shifts("?from=2026-11-01&to=2026-11-01")).body, "shifts")).toEqual(["shift-5", "shift-6"]);
      expect(ids((await shifts("?from=2026-11-27&to=2026-11-27")).body, "shifts")).toEqual(["shift-8"]);
      expect(ids((await shifts("?from=2027-01-01")).body, "shifts")).toEqual([]);
    });

    it("puts a night shift on the day it starts, never on the day it ends", async () => {
      await addShifts();
      // shift-4 runs 2026-10-31 19:00 to 2026-11-01 07:00, shift-6 runs 2026-11-01 08:00 to 2026-11-02 08:00.
      expect(ids((await shifts("?from=2026-10-31&to=2026-10-31")).body, "shifts")).toEqual(["shift-4"]);
      expect(ids((await shifts("?from=2026-11-02&to=2026-11-02")).body, "shifts")).toEqual([]);
      expect(ids((await shifts("?to=2026-10-30&from=2026-10-05")).body, "shifts")).toEqual([]);
      expect(ids((await shifts("?from=2026-11-01&to=2026-11-01")).body, "shifts")).toContain("shift-6");
    });

    it("counts a window in X-Total-Count and works with paging, the filters, `q` and `sort`", async () => {
      await addShifts();
      const page = await shifts("?from=2026-10-31&limit=2&offset=1");
      expect(ids(page.body, "shifts")).toEqual(["shift-5", "shift-6"]);
      expect(page.headers.get("X-Total-Count")).toBe("5");
      expect(ids((await shifts("?from=2026-10-31&status=open")).body, "shifts")).toEqual(["shift-5"]);
      expect(ids((await shifts("?from=2026-10-31&claimedBy=nurse-2")).body, "shifts")).toEqual(["shift-4", "shift-6"]);
      expect(ids((await shifts("?from=2026-10-01&q=lpn&to=2026-11-01")).body, "shifts")).toEqual(["shift-2", "shift-5"]);
      expect(ids((await shifts("?from=2026-10-31&to=2026-11-01&sort=-date")).body, "shifts")).toEqual(["shift-6", "shift-5", "shift-4"]);
      expect((await shifts("?from=2026-10-31&to=2026-11-01&limit=1")).headers.get("X-Total-Count")).toBe("3");
    });

    it("works for every role, and an agency's window holds only its own shifts (rule 38)", async () => {
      for (const as of ["nurse-1", "agency-a", "admin-1"] as const) {
        expect(ids((await shifts("?from=2026-10-03&to=2026-10-03", as)).body, "shifts")).toEqual(["shift-2"]);
      }
      expect(ids((await shifts("?from=2026-10-03&to=2026-10-03", "agency-b")).body, "shifts")).toEqual([]);
    });
  });

  it.each(BAD_DATES)("answers 400 to %s", async (query, error) => {
    expect(await shifts(query)).toMatchObject({ status: 400, body: { error } });
  });

  it("answers 401 first, even with a bad window, and writes an audit row for a signed-in 400", async () => {
    expect(await shifts("?from=nope", null)).toMatchObject({ status: 401, body: { error: "Not signed in" } });
    expect(await db.select().from(auditLog)).toEqual([]);
    await shifts("?from=nope");
    expect(await db.select().from(auditLog)).toMatchObject([{ actorId: "admin-1", outcome: "denied", action: "GET /api/shifts" }]);
  });
});

describe("B15 date window: creation order", () => {
  // A window of up to 1,000 shifts is sorted from its date index, a bigger one may walk the id index (src/lib/shifts.ts).
  // Both must give the same order: shorter id first, then alphabetical, so shift-9 comes before shift-10.
  const fill = (count: number, date: string) =>
    db.execute(`insert into shifts (agency_id, role, date, start_time, end_time) select 'agency-b', 'RN', date '${date}', '07:00', '19:00' from generate_series(1, ${count})`);

  it("lists a small window in numeric id order", async () => {
    await fill(12, "2027-01-05");
    const { body, headers } = await shifts("?from=2027-01-05&to=2027-01-05");
    expect(headers.get("X-Total-Count")).toBe("12");
    expect(ids(body, "shifts")).toEqual(Array.from({ length: 12 }, (_, i) => `shift-${i + 4}`));
    expect(ids((await shifts("?from=2027-01-05&sort=-id&limit=3")).body, "shifts")).toEqual(["shift-15", "shift-14", "shift-13"]);
    expect(ids((await agency("agency-b", "?from=2027-01-05&limit=2&offset=5", "agency-b")).body, "shifts")).toEqual(["shift-9", "shift-10"]);
  });

  it("lists a window of more than 1,000 shifts in the same order, page by page", async () => {
    await fill(1_100, "2027-01-05");
    const last = await shifts("?from=2027-01-05&limit=6&offset=1095");
    expect(last.headers.get("X-Total-Count")).toBe("1100");
    expect(ids(last.body, "shifts")).toEqual(["shift-1099", "shift-1100", "shift-1101", "shift-1102", "shift-1103"]);
    expect(ids((await shifts("?from=2027-01-05&limit=3&offset=5")).body, "shifts")).toEqual(["shift-9", "shift-10", "shift-11"]);
    expect(ids((await shifts("?from=2027-01-05&limit=2&offset=994")).body, "shifts")).toEqual(["shift-998", "shift-999"]);
  });
});

describe("B15 date window: GET /api/agencies/:agencyId/shifts", () => {
  it("answers exactly as before with no window or an empty one", async () => {
    const plain = await agency("agency-a", "", "agency-a");
    expect(ids(plain.body, "shifts")).toEqual(["shift-1", "shift-2"]);
    expect((await agency("agency-a", "?from=&to=", "agency-a")).body).toEqual(plain.body);
  });

  it("windows only the agency's own shifts", async () => {
    await addShifts();
    expect(await agency("agency-a", "?from=2026-11-01", "agency-a")).toMatchObject({
      status: 200,
      body: { agencyId: "agency-a" },
    });
    expect(ids((await agency("agency-a", "?from=2026-11-01", "agency-a")).body, "shifts")).toEqual(["shift-5", "shift-8"]);
    expect(ids((await agency("agency-a", "?to=2026-10-31", "agency-a")).body, "shifts")).toEqual(["shift-1", "shift-2", "shift-4"]);
    expect(ids((await agency("agency-a", "?from=2026-11-01&to=2026-11-01", "agency-a")).body, "shifts")).toEqual(["shift-5"]);
    expect(ids((await agency("agency-b", "?from=2026-11-01&to=2026-11-01", "agency-b")).body, "shifts")).toEqual(["shift-6"]);
    expect(ids((await agency("agency-b", "?from=2026-11-01&to=2026-11-01", "admin-1")).body, "shifts")).toEqual(["shift-6"]);
  });

  it("puts a night shift on its start day and keeps paging, filters and the total", async () => {
    await addShifts();
    expect(ids((await agency("agency-a", "?from=2026-10-31&to=2026-10-31", "agency-a")).body, "shifts")).toEqual(["shift-4"]);
    expect(ids((await agency("agency-a", "?from=2026-11-02&to=2026-11-02", "agency-a")).body, "shifts")).toEqual([]);
    const page = await agency("agency-a", "?from=2026-10-03&limit=2&offset=1&status=filled", "agency-a");
    expect(ids(page.body, "shifts")).toEqual(["shift-4", "shift-8"]);
    expect(page.headers.get("X-Total-Count")).toBe("3");
  });

  it("checks sign-in, then role, then ownership, and only then the window (rule 25)", async () => {
    expect(await agency("agency-a", "?from=nope", null)).toMatchObject({ status: 401 });
    expect(await agency("agency-a", "?from=nope", "nurse-1")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect(await agency("agency-a", "?from=nope", "agency-b")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect(await agency("agency-a", "?from=2026-11-01&to=2026-10-01", "agency-a")).toMatchObject({ status: 400 });
    expect(await agency("agency-a", "?from=nope", "admin-1")).toMatchObject({ status: 400 });
    expect(await agency("agency-b", "?from=2026-10-01", "agency-a")).toMatchObject({ status: 403 });
    expect(await agency("agency-z", "?from=2026-10-01", "admin-1")).toMatchObject({ status: 404 });
  });

  it.each(BAD_DATES)("answers 400 to %s", async (query, error) => {
    expect(await agency("agency-a", query, "agency-a")).toMatchObject({ status: 400, body: { error } });
  });
});

describe("B15 date window: the shift counts", () => {
  it("answers exactly as before with no window or an empty one", async () => {
    const plain = { counts: { open: 2, filled: 1, cancelled: 0 }, total: 3 };
    expect((await counts("")).body).toEqual(plain);
    expect((await counts("?from=&to=")).body).toEqual(plain);
    expect((await agencyCount("agency-a", "?from=&to=", "agency-a")).body).toEqual({ agencyId: "agency-a", counts: { open: 1, filled: 1, cancelled: 0 }, total: 2 });
  });

  it("counts the same shifts the list shows for the same window", async () => {
    await addShifts();
    for (const query of ["?from=2026-11-01", "?to=2026-10-31", "?from=2026-10-31&to=2026-11-01", "?from=2026-11-01&to=2026-11-01", "?from=2027-01-01"]) {
      const list = (await shifts(query)).body as { shifts: { status: string }[] };
      const { body } = await counts(query);
      expect(body).toEqual({
        counts: { open: list.shifts.filter((s) => s.status === "open").length, filled: list.shifts.filter((s) => s.status === "filled").length, cancelled: 0 },
        total: list.shifts.length,
      });
    }
    expect((await counts("?from=2026-11-01&to=2026-11-01")).body).toEqual({ counts: { open: 1, filled: 1, cancelled: 0 }, total: 2 });
  });

  it("counts one agency's window, and a cancel only inside the window", async () => {
    await addShifts();
    expect((await agencyCount("agency-a", "?from=2026-11-01", "agency-a")).body).toEqual({
      agencyId: "agency-a",
      counts: { open: 1, filled: 1, cancelled: 0 },
      total: 2,
    });
    await db.execute(`update shifts set status = 'open', claimed_by = null where id = 'shift-2'`);
    await db.execute(
      `insert into cancellations (shift_id, reason, previous_nurse_id, agency_id, cancelled_by) values ('shift-2', 'no-show', 'nurse-1', 'agency-a', 'admin-1')`,
    );
    expect((await agencyCount("agency-a", "?to=2026-10-03", "agency-a")).body).toMatchObject({ counts: { open: 2, filled: 0, cancelled: 1 }, total: 2 });
    expect((await agencyCount("agency-a", "?from=2026-10-04", "agency-a")).body).toMatchObject({ counts: { cancelled: 0 } });
  });

  it("checks sign-in, then role, then ownership, then the window", async () => {
    expect(await counts("?from=nope", null)).toMatchObject({ status: 401 });
    expect(await agencyCount("agency-a", "?from=nope", "nurse-1")).toMatchObject({ status: 403 });
    expect(await agencyCount("agency-a", "?from=nope", "agency-b")).toMatchObject({ status: 403 });
    expect(await agencyCount("agency-a", "?from=nope", "agency-a")).toMatchObject({ status: 400 });
  });

  it.each(BAD_DATES)("answers 400 to %s", async (query, error) => {
    expect(await counts(query)).toMatchObject({ status: 400, body: { error } });
    expect(await agencyCount("agency-a", query, "agency-a")).toMatchObject({ status: 400, body: { error } });
  });
});

describe("B15 date window: timesheets and their export", () => {
  it("answers exactly as before with no window or an empty one", async () => {
    const plain = await sheets("");
    expect(ids(plain.body, "timesheets")).toEqual(["shift-2"]);
    expect((await sheets("?from=&to=")).body).toEqual(plain.body);
    expect((await exported("?from=&to=")).rows).toEqual(["shift-2"]);
  });

  it("narrows inside 'dated today or earlier' (rule 45): tomorrow's shift never shows", async () => {
    await addShifts();
    expect(ids((await sheets("")).body, "timesheets")).toEqual(["shift-2", "shift-4", "shift-6", "shift-7"]);
    expect(ids((await sheets("?from=2026-11-01")).body, "timesheets")).toEqual(["shift-6", "shift-7"]);
    expect(ids((await sheets("?from=2026-11-27")).body, "timesheets")).toEqual([]);
    expect(ids((await sheets("?from=2026-11-27&to=2026-11-27")).body, "timesheets")).toEqual([]);
    expect(ids((await sheets("?to=2026-12-31")).body, "timesheets")).toEqual(["shift-2", "shift-4", "shift-6", "shift-7"]);
    expect(ids((await sheets("?to=2026-10-31")).body, "timesheets")).toEqual(["shift-2", "shift-4"]);
    expect(ids((await sheets("?from=2026-11-26&to=2026-11-26")).body, "timesheets")).toEqual(["shift-7"]);
  });

  it("`from` alone, `to` alone, both and a single day, on the start date of a night shift", async () => {
    await addShifts();
    expect(ids((await sheets("?from=2026-10-31&to=2026-11-01")).body, "timesheets")).toEqual(["shift-4", "shift-6"]);
    expect(ids((await sheets("?from=2026-10-31&to=2026-10-31")).body, "timesheets")).toEqual(["shift-4"]);
    expect(ids((await sheets("?from=2026-11-02&to=2026-11-02")).body, "timesheets")).toEqual([]);
    const { body } = await sheets("?from=2026-10-31&to=2026-10-31");
    expect(body).toMatchObject({ timesheets: [{ shiftId: "shift-4", date: "2026-10-31", startTime: "19:00", endTime: "07:00", hours: 12 }] });
  });

  it("keeps the scope, paging, the total, `q` and `sort`", async () => {
    await addShifts();
    expect(ids((await sheets("?from=2026-10-31", "nurse-1")).body, "timesheets")).toEqual(["shift-7"]);
    expect(ids((await sheets("?from=2026-10-31", "nurse-2")).body, "timesheets")).toEqual(["shift-4", "shift-6"]);
    expect(ids((await sheets("?from=2026-10-01", "agency-a")).body, "timesheets")).toEqual(["shift-2", "shift-4"]);
    expect(ids((await sheets("?from=2026-10-01&agencyId=agency-b")).body, "timesheets")).toEqual(["shift-6", "shift-7"]);
    const page = await sheets("?from=2026-10-01&limit=2&offset=1&sort=-date");
    expect(ids(page.body, "timesheets")).toEqual(["shift-6", "shift-4"]);
    expect(page.headers.get("X-Total-Count")).toBe("4");
    expect(ids((await sheets("?from=2026-10-31&q=lpn")).body, "timesheets")).toEqual([]);
    expect(ids((await sheets("?from=2026-10-01&to=2026-10-31&q=rn")).body, "timesheets")).toEqual(["shift-4"]);
  });

  it("exports the same rows as the list for the same window, and says so in the audit row", async () => {
    await addShifts();
    for (const [query, as] of [
      ["?from=2026-11-01", "admin-1"],
      ["?to=2026-10-31", "admin-1"],
      ["?from=2026-10-31&to=2026-11-01", "admin-1"],
      ["?from=2026-11-26&to=2026-11-26", "nurse-1"],
      ["?from=2026-11-27", "admin-1"],
    ] as const) {
      const { response, rows } = await exported(query, as);
      expect(response.status).toBe(200);
      expect(rows).toEqual(ids((await sheets(query, as)).body, "timesheets"));
      expect(response.headers.get("X-Total-Count")).toBe(String(rows.length));
    }
    const { rows } = await exported("?from=2026-10-31&to=2026-11-01&sort=-date");
    expect(rows).toEqual(["shift-6", "shift-4"]);
    const [latest] = await db.select().from(auditLog).where(eq(auditLog.action, "timesheets.export")).orderBy(desc(auditLog.id)).limit(1);
    expect(latest.detail).toEqual({ filters: { sort: { field: "date", desc: true }, from: "2026-10-31", to: "2026-11-01" }, rows: 2 });
  });

  it("checks sign-in, then the window", async () => {
    expect(await sheets("?from=nope", null)).toMatchObject({ status: 401 });
    expect((await exported("?from=nope", null)).response.status).toBe(401);
  });

  it.each(BAD_DATES)("answers 400 to %s", async (query, error) => {
    expect(await sheets(query)).toMatchObject({ status: 400, body: { error } });
    const { response } = await exported(query);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
  });
});
