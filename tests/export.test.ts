import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/db/client";
import { auditLog, shifts } from "@/db/schema";
import { call, callJson, type SeedUser } from "./api";
import { csvCell, csvResponse } from "@/lib/csv";
import { GET as listAudit } from "@/app/api/audit-log/route";
import { GET as exportAudit, POST as postExportAudit } from "@/app/api/audit-log/export/route";
import { GET as listTimesheets } from "@/app/api/timesheets/route";
import { GET as exportTimesheets, POST as postExportTimesheets } from "@/app/api/timesheets/export/route";

const AUDIT_HEADER = "id,createdAt,actorId,actorName,action,outcome,target,detail";
const TIMESHEET_HEADER = "shiftId,date,startTime,endTime,hours,role,nurseId,nurseName,agencyId,agencyName";

/** Reads the raw bytes. `Response.text()` would drop the byte-order mark, which is exactly what we want to see. */
async function download(handler: Parameters<typeof call>[0], path: string, as?: SeedUser) {
  const response = await call(handler, "GET", path, { as });
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await response.arrayBuffer());
  return { response, status: response.status, headers: response.headers, text };
}

/** Splits a CSV body (without its BOM) into rows of cells, following RFC 4180 quoting. */
function parseCsv(text: string): string[][] {
  const body = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (quoted) {
      if (char === '"' && body[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\r" && body[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else cell += char;
  }
  return rows;
}

const auditRows = () => db.select().from(auditLog).orderBy(auditLog.id);
const exportRows = async () => (await auditRows()).filter((row) => row.action.endsWith(".export"));

describe("csvCell", () => {
  it("quotes only what needs it, doubling quotes", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell("two\r\nlines")).toBe('"two\r\nlines"');
  });

  it("leaves numbers alone and turns null into an empty cell", () => {
    expect(csvCell(12)).toBe("12");
    expect(csvCell(-3.5)).toBe("-3.5");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("puts a quote in front of text a spreadsheet would run as a formula", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@sum")).toBe("'@sum");
    expect(csvCell("\tx")).toBe("'\tx");
    expect(csvCell("\rx")).toBe('"\'\rx"');
    expect(csvCell("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
  });

  it("writes dates as ISO text and objects as JSON text", () => {
    expect(csvCell(new Date("2026-11-01T10:00:00Z"))).toBe("2026-11-01T10:00:00.000Z");
    expect(csvCell({ a: 1, b: "x" })).toBe('"{""a"":1,""b"":""x""}"');
  });
});

describe("csvResponse", () => {
  it("errors the stream when a later batch fails, so a half file never looks complete", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const done = vi.fn(async () => undefined);
    const response = csvResponse({
      name: "x",
      columns: ["a"],
      first: { rows: [{ a: 1 }], total: 3 },
      next: async () => {
        throw new Error("database went away");
      },
      done,
    });
    await expect(response.arrayBuffer()).rejects.toThrow("database went away");
    // The first row already left, so the audit row still records it, marked as not complete.
    expect(done).toHaveBeenCalledExactlyOnceWith(1, false);
    vi.restoreAllMocks();
  });

  it("still records the rows already sent when the downloader stops halfway", async () => {
    const done = vi.fn(async () => undefined);
    const response = csvResponse({
      name: "x",
      columns: ["a"],
      first: { rows: [{ a: 1 }, { a: 2 }], total: 5 },
      next: async () => [{ a: 3 }],
      done,
    });
    const reader = response.body!.getReader();
    await reader.read();
    await reader.cancel();
    expect(done).toHaveBeenCalledExactlyOnceWith(2, false);
  });

  it("calls done once, as complete, after the last row", async () => {
    const done = vi.fn(async () => undefined);
    const response = csvResponse({ name: "x", columns: ["a"], first: { rows: [{ a: 1 }], total: 1 }, next: async () => [], done });
    await response.arrayBuffer();
    expect(done).toHaveBeenCalledExactlyOnceWith(1, true);
  });
});

describe("GET /api/audit-log/export", () => {
  const get = (query = "", as: SeedUser | undefined = "admin-1") => download(exportAudit, `/api/audit-log/export${query}`, as);

  it("answers 401 with no token and 403, with a denied row, for a nurse and an agency", async () => {
    expect((await callJson(exportAudit, "GET", "/api/audit-log/export")).status).toBe(401);
    for (const as of ["nurse-1", "agency-a"] as const) {
      const denied = await callJson(exportAudit, "GET", "/api/audit-log/export", { as });
      expect(denied).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    }
    expect(await auditRows()).toMatchObject([
      { actorId: "nurse-1", action: "GET /api/audit-log/export", outcome: "denied" },
      { actorId: "agency-a", action: "GET /api/audit-log/export", outcome: "denied" },
    ]);
  });

  it("sends a CSV file with the right headers, a byte-order mark and CRLF line endings", async () => {
    await db.insert(auditLog).values({ actorId: "nurse-1", action: "shift.claim", outcome: "ok", target: "shift-2", createdAt: new Date("2026-11-01T10:00:00Z") });
    const { status, headers, text } = await get();
    expect(status).toBe(200);
    expect(headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(headers.get("Content-Disposition")).toBe('attachment; filename="audit-log-2026-11-26.csv"');
    expect(headers.get("Cache-Control")).toBe("private, no-store");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Total-Count")).toBe("1");
    expect(text.startsWith("﻿" + AUDIT_HEADER + "\r\n")).toBe(true);
    expect(text.endsWith("\r\n")).toBe(true);
    expect(text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(parseCsv(text)[1]).toMatchObject({ 1: "2026-11-01T10:00:00.000Z", 2: "nurse-1", 3: "Maria Lopez", 4: "shift.claim", 5: "ok", 6: "shift-2", 7: "" });
  });

  it("gives the same rows, in the same order, as the list, for filters, q and sort", async () => {
    await db.insert(auditLog).values([
      { actorId: "nurse-1", action: "shift.claim", outcome: "ok", target: "shift-2", createdAt: new Date("2026-11-01T10:00:00Z") },
      { actorId: "agency-a", action: "shift.post", outcome: "ok", target: "shift-4", createdAt: new Date("2026-11-02T10:00:00Z") },
      { actorId: "nurse-2", action: "credential.upload", outcome: "ok", target: "cred-3", createdAt: new Date("2026-11-03T10:00:00Z") },
      { actorId: "nurse-1", action: "POST /api/shifts/shift-1/claim", outcome: "denied", target: null, createdAt: new Date("2026-11-04T10:00:00Z") },
    ]);
    for (const query of ["", "?outcome=denied", "?actorId=nurse-1", "?q=shift", "?q=maria", "?sort=action", "?sort=-actorName", "?q=shift&sort=-createdAt&outcome=ok", "?q=nomatchatall"]) {
      const list = await callJson(listAudit, "GET", `/api/audit-log${query}${query ? "&" : "?"}limit=100`, { as: "admin-1" });
      const listIds = (list.body as { entries: { id: number }[] }).entries.map((entry) => entry.id);
      const exported = await get(query);
      expect(exported.status).toBe(200);
      expect(parseCsv(exported.text).slice(1).map((cells) => Number(cells[0])), query).toEqual(listIds);
      expect(exported.headers.get("X-Total-Count"), query).toBe(list.headers.get("X-Total-Count"));
    }
  });

  it("ignores limit and offset and gives every matching row", async () => {
    await db.insert(auditLog).values(Array.from({ length: 12 }, () => ({ actorId: "nurse-1", action: "shift.claim", outcome: "ok" as const, target: "shift-2" })));
    const { text, headers } = await get("?limit=3&offset=5");
    expect(headers.get("X-Total-Count")).toBe("12");
    expect(parseCsv(text)).toHaveLength(13);
  });

  it("answers a bad query with a JSON 400, not a file", async () => {
    const bad = await callJson(exportAudit, "GET", "/api/audit-log/export?sort=nope", { as: "admin-1" });
    expect(bad).toMatchObject({ status: 400, body: { error: "sort: must be one of createdAt, action, actorName" } });
  });

  it("quotes commas, quotes and line breaks, and writes detail as JSON text", async () => {
    await db.insert(auditLog).values({ actorId: "nurse-1", action: 'odd, "action"', outcome: "ok", target: "line one\nline two", detail: { note: "a,b" } });
    const [, row] = parseCsv((await get("?q=odd")).text);
    expect(row[4]).toBe('odd, "action"');
    expect(row[6]).toBe("line one\nline two");
    expect(JSON.parse(row[7])).toEqual({ note: "a,b" });
  });

  it("writes exactly one ok audit row per export, with the filters and the row count", async () => {
    await db.insert(auditLog).values([
      { actorId: "nurse-1", action: "shift.claim", outcome: "ok", target: "shift-2" },
      { actorId: "nurse-2", action: "shift.claim", outcome: "ok", target: "shift-3" },
    ]);
    await get("?actorId=nurse-1&q=claim&sort=-action&limit=1&offset=9");
    expect(await exportRows()).toMatchObject([
      { actorId: "admin-1", action: "audit-log.export", outcome: "ok", detail: { filters: { actorId: "nurse-1", q: "claim", sort: { field: "action", desc: true } }, rows: 1 } },
    ]);
    const filters = (await exportRows())[0].detail?.filters as Record<string, unknown>;
    expect(filters).not.toHaveProperty("limit");
    expect(filters).not.toHaveProperty("offset");
    await get();
    expect(await exportRows()).toHaveLength(2);
  });

  it("returns every row of a large log across batch boundaries, with no gaps and no duplicates", async () => {
    await db.execute(sql`
      insert into audit_log (actor_id, created_at, action, outcome, target)
      select 'nurse-1', timestamp with time zone '2026-01-01 00:00:00+00' + (n % 40) * interval '1 minute', 'shift.claim', 'ok', 'shift-' || n
      from generate_series(1, 2600) as n`);
    const { text, headers } = await get("?q=shift.claim");
    const ids = parseCsv(text).slice(1).map((cells) => Number(cells[0]));
    expect(headers.get("X-Total-Count")).toBe("2600");
    expect(ids).toHaveLength(2600);
    expect(new Set(ids).size).toBe(2600);
    // The same order the database gives with no paging at all.
    const expected = await db.select({ id: auditLog.id }).from(auditLog).where(sql`action = 'shift.claim'`).orderBy(sql`created_at desc, id desc`);
    expect(ids).toEqual(expected.map((row) => row.id));
  });

  it("pages by keyset on the default order: rows a microsecond apart are neither skipped nor repeated (F20)", async () => {
    // A JavaScript Date keeps milliseconds only. The keyset reads the last row's time back from the table, so rows inside one
    // millisecond keep their order across a batch boundary.
    await db.execute(sql`
      insert into audit_log (actor_id, created_at, action, outcome, target)
      select 'nurse-1', timestamp with time zone '2026-01-01 00:00:00+00' + (n % 7) * interval '1 microsecond', 'shift.claim', 'ok', 'shift-' || n
      from generate_series(1, 2600) as n`);
    const { text } = await get("?action=shift.claim");
    const ids = parseCsv(text).slice(1).map((cells) => Number(cells[0]));
    const expected = await db.select({ id: auditLog.id }).from(auditLog).where(sql`action = 'shift.claim'`).orderBy(sql`created_at desc, id desc`);
    expect(ids).toEqual(expected.map((row) => row.id));
  });

  it("is not shifted by rows written while it streams: no row twice, none lost (F20)", async () => {
    await db.execute(sql`
      insert into audit_log (actor_id, created_at, action, outcome, target)
      select 'nurse-1', timestamp with time zone '2026-01-01 00:00:00+00' + n * interval '1 second', 'shift.claim', 'ok', 'shift-' || n
      from generate_series(1, 2500) as n`);
    const response = await call(exportAudit, "GET", "/api/audit-log/export?action=shift.claim", { as: "admin-1" });
    const reader = response.body!.getReader();
    const chunks: Uint8Array[] = [];
    const first = await reader.read();
    chunks.push(first.value!);
    // 300 newer rows land at the top of "newest first" after the first batch left. With OFFSET paging, the next batch would
    // repeat 300 rows already sent.
    await db.execute(sql`
      insert into audit_log (actor_id, created_at, action, outcome, target)
      select 'nurse-1', now(), 'shift.claim', 'ok', 'late-' || n from generate_series(1, 300) as n`);
    for (let part = await reader.read(); !part.done; part = await reader.read()) chunks.push(part.value);
    const text = new TextDecoder().decode(Buffer.concat(chunks));
    const ids = parseCsv(text).slice(1).map((cells) => Number(cells[0]));
    expect(ids).toHaveLength(2500);
    expect(new Set(ids).size).toBe(2500);
    expect(parseCsv(text).slice(1).some((cells) => cells[6].startsWith("late-"))).toBe(false);
  });

  it("answers 405 for other methods", async () => {
    expect((await call(async () => postExportAudit(), "POST", "/api/audit-log/export", { as: "admin-1" })).status).toBe(405);
  });
});

describe("GET /api/timesheets/export", () => {
  const get = (as: SeedUser | undefined, query = "") => download(exportTimesheets, `/api/timesheets/export${query}`, as);

  const insertShift = (values: Partial<typeof shifts.$inferInsert>) =>
    db.insert(shifts).values({ agencyId: "agency-b", role: "RN", date: "2026-10-20", startTime: "07:00", endTime: "19:00", status: "filled", claimedBy: "nurse-2", ...values });

  it("answers 401 with no token", async () => {
    expect((await callJson(exportTimesheets, "GET", "/api/timesheets/export")).status).toBe(401);
  });

  it("sends the seed timesheet as a CSV file with the right headers", async () => {
    const { status, headers, text } = await get("admin-1");
    expect(status).toBe(200);
    expect(headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(headers.get("Content-Disposition")).toBe('attachment; filename="timesheets-2026-11-26.csv"');
    expect(headers.get("Cache-Control")).toBe("private, no-store");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Total-Count")).toBe("1");
    expect(text).toBe(`﻿${TIMESHEET_HEADER}\r\nshift-2,2026-10-03,07:00,19:00,12,LPN,nurse-1,Maria Lopez,agency-a,Sunrise Health Staffing\r\n`);
  });

  it("scopes by role like the list", async () => {
    expect(parseCsv((await get("nurse-1")).text).map((cells) => cells[0])).toEqual(["shiftId", "shift-2"]);
    const none = await get("nurse-2");
    expect(none.text).toBe(`﻿${TIMESHEET_HEADER}\r\n`);
    expect(none.headers.get("X-Total-Count")).toBe("0");
    expect(parseCsv((await get("agency-a")).text).map((cells) => cells[0])).toEqual(["shiftId", "shift-2"]);
    expect((await get("agency-b")).text).toBe(`﻿${TIMESHEET_HEADER}\r\n`);
  });

  it("lets a nurse or agency filter only inside their own rows, and the admin by nurse and agency", async () => {
    // Filters meant for the admin do not widen a nurse's or an agency's scope.
    expect((await get("nurse-2", "?nurseId=nurse-1")).headers.get("X-Total-Count")).toBe("0");
    expect((await get("agency-b", "?agencyId=agency-a")).headers.get("X-Total-Count")).toBe("0");
    expect((await get("admin-1", "?nurseId=nurse-1")).headers.get("X-Total-Count")).toBe("1");
    expect((await get("admin-1", "?nurseId=nurse-2")).headers.get("X-Total-Count")).toBe("0");
    expect((await get("admin-1", "?agencyId=agency-a")).headers.get("X-Total-Count")).toBe("1");
    expect((await get("admin-1", "?agencyId=agency-b")).headers.get("X-Total-Count")).toBe("0");
  });

  it("gives the same rows, in the same order, as the list, for q and sort", async () => {
    await insertShift({ role: "RN", date: "2026-09-01" });
    await insertShift({ role: "CNA", date: "2026-09-02", claimedBy: "nurse-1", agencyId: "agency-a" });
    await insertShift({ role: "LPN", date: "2026-09-03", startTime: "19:00", endTime: "07:00" });
    for (const query of ["", "?q=rn", "?q=maria", "?q=metro", "?sort=hours", "?sort=-hours", "?sort=-date", "?sort=nurseName", "?sort=-agencyName", "?q=lpn&sort=-date", "?agencyId=agency-b&sort=date"]) {
      const list = await callJson(listTimesheets, "GET", `/api/timesheets${query}${query ? "&" : "?"}limit=100`, { as: "admin-1" });
      const listIds = (list.body as { timesheets: { shiftId: string }[] }).timesheets.map((row) => row.shiftId);
      const exported = await get("admin-1", query);
      expect(parseCsv(exported.text).slice(1).map((cells) => cells[0]), query).toEqual(listIds);
      expect(exported.headers.get("X-Total-Count"), query).toBe(list.headers.get("X-Total-Count"));
    }
  });

  it("quotes commas, quotes and line breaks", async () => {
    await insertShift({ role: 'ICU, "night"\nunit' });
    const rows = parseCsv((await get("admin-1", "?q=icu")).text);
    expect(rows).toHaveLength(2);
    expect(rows[1][5]).toBe('ICU, "night"\nunit');
  });

  it("escapes text that a spreadsheet would run as a formula, but not numbers", async () => {
    await insertShift({ role: '=HYPERLINK("x")', date: "2026-10-21" });
    await insertShift({ role: "-5", date: "2026-10-22" });
    const { text } = await get("admin-1", "?sort=date");
    expect(text).toContain(`,"'=HYPERLINK(""x"")",nurse-2,`);
    expect(text).toContain(",'-5,nurse-2,");
    // `hours` is a number: written as 12, never as '12.
    expect(parseCsv(text)[1][4]).toBe("12");
    expect(text).not.toContain("'12");
  });

  it("writes exactly one ok audit row per export, with the filters and the row count", async () => {
    await get("nurse-1", "?q=lpn&sort=-date&limit=1");
    expect(await exportRows()).toMatchObject([
      { actorId: "nurse-1", action: "timesheets.export", outcome: "ok", detail: { filters: { q: "lpn", sort: { field: "date", desc: true } }, rows: 1 } },
    ]);
    await get("nurse-2");
    expect(await exportRows()).toHaveLength(2);
    expect((await exportRows())[1]).toMatchObject({ actorId: "nurse-2", detail: { rows: 0 } });
  });

  it("returns every row of a long timesheet across batch boundaries", async () => {
    await db.insert(shifts).values(
      Array.from({ length: 2300 }, (_, i) => ({
        agencyId: "agency-b",
        role: "RN",
        // One shift a day: the database refuses overlapping shifts for one nurse.
        date: new Date(Date.UTC(2000, 0, 1 + i)).toISOString().slice(0, 10),
        startTime: "07:00",
        endTime: "19:00",
        status: "filled" as const,
        claimedBy: "nurse-2",
      })),
    );
    const { text, headers } = await get("nurse-2");
    const ids = parseCsv(text).slice(1).map((cells) => cells[0]);
    expect(headers.get("X-Total-Count")).toBe("2300");
    expect(ids).toHaveLength(2300);
    expect(new Set(ids).size).toBe(2300);
  });

  it("answers 405 for other methods", async () => {
    expect((await call(async () => postExportTimesheets(), "POST", "/api/timesheets/export", { as: "admin-1" })).status).toBe(405);
  });
});
