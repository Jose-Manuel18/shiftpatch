import { asc, eq } from "drizzle-orm";
import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { auditLog, cancellations, credentials, shifts } from "@/db/schema";
import { call, callJson } from "./api";
import { GET as listAudit } from "@/app/api/audit-log/route";
import { GET as listCancellations } from "@/app/api/cancellations/route";
import { GET as getFile } from "@/app/api/credentials/[id]/file/route";
import { POST as review } from "@/app/api/credentials/[id]/review/route";
import { GET as listCredentials, POST as upload } from "@/app/api/credentials/route";
import { POST as cancelShift } from "@/app/api/shifts/[id]/cancel/route";
import { POST as claimShift } from "@/app/api/shifts/[id]/claim/route";
import { DELETE as deleteShifts, POST as postShift } from "@/app/api/shifts/route";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as me, POST as postMe } from "@/app/api/me/route";
import { GET as listAgencyShifts } from "@/app/api/agencies/[agencyId]/shifts/route";
import { GET as listTimesheets } from "@/app/api/timesheets/route";

const FILE_ERROR = { error: "File must be a PDF, JPG or PNG under 4 MB" };
const PDF = Buffer.from("%PDF-1.4 test");

const form = (bytes: Uint8Array, name = "license.pdf", expiresOn = "2027-06-30") => {
  const data = new FormData();
  data.set("file", new File([new Uint8Array(bytes)], name));
  data.set("expiresOn", expiresOn);
  return data;
};

const uploadAs = (as: "nurse-1" | "nurse-2", data: FormData) => callJson(upload, "POST", "/api/credentials", { as, form: data });

const uploaded = async (as: "nurse-1" | "nurse-2" = "nurse-1") => {
  const { body } = await uploadAs(as, form(PDF));
  return (body as { id: string }).id;
};

const claimShift_ = (id: string) => callJson(claimShift, "POST", `/api/shifts/${id}/claim`, { as: "nurse-1", params: { id } });

const deniedRows = () => db.select().from(auditLog).where(eq(auditLog.outcome, "denied"));

describe("POST /api/credentials", () => {
  it("stores a pending credential for the nurse in the token", async () => {
    const { status, body } = await uploadAs("nurse-1", form(PDF, "C:\\docs\\license.pdf"));
    expect(status).toBe(201);
    expect(body).toMatchObject({
      nurseId: "nurse-1",
      nurseName: "Maria Lopez",
      expiresOn: "2027-06-30",
      status: "pending",
      fileName: "license.pdf",
      hasFile: true,
      reviewedBy: null,
      reviewedAt: null,
    });
    expect(JSON.stringify(body)).not.toContain("fileData");
  });

  it("replaces the nurse's earlier unreviewed upload, so files cannot pile up", async () => {
    const first = await uploaded("nurse-1");
    const second = await uploaded("nurse-1");
    const pending = await db.select({ id: credentials.id }).from(credentials).where(eq(credentials.status, "pending"));
    expect(first).not.toBe(second);
    expect(pending).toEqual([{ id: second }]);
  });

  it("detects the type from the bytes, not the name", async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    const { body } = await uploadAs("nurse-1", form(png, "scan.pdf"));
    const [row] = await db.select().from(credentials).where(eq(credentials.id, (body as { id: string }).id));
    expect(row.fileType).toBe("image/png");
  });

  it("refuses a .pdf name with non-PDF bytes", async () => {
    expect(await uploadAs("nurse-1", form(Buffer.from("hello world"), "fake.pdf"))).toMatchObject({
      status: 400,
      body: FILE_ERROR,
    });
  });

  it("refuses a file over 4 MB", async () => {
    const big = Buffer.concat([PDF, Buffer.alloc(4 * 1024 * 1024)]);
    expect(await uploadAs("nurse-1", form(big))).toMatchObject({ status: 400, body: FILE_ERROR });
  });

  it("refuses a missing file and a bad date", async () => {
    expect(await uploadAs("nurse-1", new FormData())).toMatchObject({ status: 400, body: FILE_ERROR });
    expect((await uploadAs("nurse-1", form(PDF, "a.pdf", "2027-02-30"))).status).toBe(400);
  });

  it("answers 401 with no token and 403 for an agency, with an audit row", async () => {
    expect((await callJson(upload, "POST", "/api/credentials", { form: form(PDF) })).status).toBe(401);
    expect((await callJson(upload, "POST", "/api/credentials", { as: "agency-a", form: form(PDF) })).status).toBe(403);
    expect(await deniedRows()).toHaveLength(1);
  });
});

describe("GET /api/credentials", () => {
  it("shows a nurse only their own, and the admin all with filters", async () => {
    await uploaded("nurse-1");
    const mine = await callJson(listCredentials, "GET", "/api/credentials", { as: "nurse-2" });
    expect(mine.body).toMatchObject({ credentials: [{ id: "cred-2", nurseId: "nurse-2", hasFile: false }] });

    const all = await callJson(listCredentials, "GET", "/api/credentials", { as: "admin-1" });
    expect(all.headers.get("X-Total-Count")).toBe("3");
    expect((all.body as { credentials: { id: string }[] }).credentials[0].id).toBe("cred-3");

    const pending = await callJson(listCredentials, "GET", "/api/credentials?status=pending&nurseId=nurse-1", { as: "admin-1" });
    expect(pending.headers.get("X-Total-Count")).toBe("1");
    const none = await callJson(listCredentials, "GET", "/api/credentials?status=rejected", { as: "admin-1" });
    expect(none.body).toEqual({ credentials: [] });
  });

  it("pages the list", async () => {
    const page = await callJson(listCredentials, "GET", "/api/credentials?limit=1&offset=1", { as: "admin-1" });
    expect((page.body as { credentials: unknown[] }).credentials).toHaveLength(1);
    expect(page.headers.get("X-Total-Count")).toBe("2");
  });

  it("answers 401 with no token and 403 for an agency", async () => {
    expect((await callJson(listCredentials, "GET", "/api/credentials")).status).toBe(401);
    expect((await callJson(listCredentials, "GET", "/api/credentials", { as: "agency-a" })).status).toBe(403);
  });
});

describe("POST /api/credentials/:id/review", () => {
  const post = (id: string, as?: "admin-1" | "nurse-1", decision: unknown = "approved") =>
    callJson(review, "POST", `/api/credentials/${id}/review`, { as, params: { id }, body: { decision } });

  it("approves a pending credential, audits it, and refuses a second review with 409", async () => {
    const id = await uploaded();
    const first = await post(id, "admin-1");
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ id, status: "approved", reviewedBy: "admin-1" });
    expect((first.body as { reviewedAt: string }).reviewedAt).toBeTruthy();
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "credential.review"))).toHaveLength(1);

    expect(await post(id, "admin-1", "rejected")).toMatchObject({
      status: 409,
      body: { error: "Credential was already reviewed" },
    });
    expect(await deniedRows()).toHaveLength(1);
  });

  it("answers 401, 403, 404 and 400", async () => {
    expect((await post("cred-1")).status).toBe(401);
    expect((await post("cred-1", "nurse-1")).status).toBe(403);
    expect(await post("cred-99", "admin-1")).toMatchObject({ status: 404, body: { error: "Credential not found" } });
    expect((await post("cred-1", "admin-1", "maybe")).status).toBe(400);
  });
});

describe("GET /api/credentials/:id/file", () => {
  const get = (id: string, as?: "nurse-1" | "nurse-2" | "admin-1" | "agency-a") =>
    call(getFile, "GET", `/api/credentials/${id}/file`, { as, params: { id } });

  it("sends the bytes to the owner and the admin, and audits the download", async () => {
    const id = await uploaded();
    for (const as of ["nurse-1", "admin-1"] as const) {
      const response = await get(id, as);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("application/pdf");
      expect(response.headers.get("Content-Disposition")).toContain("attachment");
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(Buffer.from(await response.arrayBuffer())).toEqual(PDF);
    }
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "credential.download"))).toHaveLength(2);
  });

  it("refuses another nurse and an agency with 403 and an audit row", async () => {
    const id = await uploaded();
    expect((await get(id, "nurse-2")).status).toBe(403);
    expect((await get(id, "agency-a")).status).toBe(403);
    expect(await deniedRows()).toHaveLength(2);
  });

  it("answers 401, and 404 for an unknown id (admin) or a seed credential with no file (owner)", async () => {
    expect((await get("cred-1")).status).toBe(401);
    expect((await get("cred-99", "admin-1")).status).toBe(404);
    expect((await get("cred-1", "nurse-1")).status).toBe(404);
  });

  it("gives a nurse the same 403 for another nurse's credential as for one that does not exist", async () => {
    const id = await uploaded("nurse-1");
    const others = [await get(id, "nurse-2"), await get("cred-99", "nurse-2"), await get("cred-1", "nurse-2")];
    for (const response of others) expect([response.status, await response.json()]).toEqual([403, { error: "Forbidden" }]);
    const rows = await deniedRows();
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row).toMatchObject({ actorId: "nurse-2", detail: { reason: "Forbidden" } });
  });
});

describe("GET /api/audit-log", () => {
  it("lists entries newest first for the admin, with filters", async () => {
    await callJson(upload, "POST", "/api/credentials", { as: "agency-a", form: form(PDF) }); // denied
    await uploaded();
    const all = await callJson(listAudit, "GET", "/api/audit-log", { as: "admin-1" });
    expect(all.headers.get("X-Total-Count")).toBe("2");
    const { entries } = all.body as { entries: { action: string; outcome: string; actorName: string }[] };
    expect(entries[0]).toMatchObject({ action: "credential.upload", outcome: "ok", actorName: "Maria Lopez" });

    const denied = await callJson(listAudit, "GET", "/api/audit-log?outcome=denied&actorId=agency-a", { as: "admin-1" });
    expect(denied.body).toMatchObject({ entries: [{ outcome: "denied", actorId: "agency-a", actorName: "Sunrise Health Staffing" }] });
    expect(denied.headers.get("X-Total-Count")).toBe("1");
  });

  it("answers 401 with no token and 403 for a nurse", async () => {
    expect((await callJson(listAudit, "GET", "/api/audit-log")).status).toBe(401);
    expect((await callJson(listAudit, "GET", "/api/audit-log", { as: "nurse-1" })).status).toBe(403);
  });
});

describe("GET /api/timesheets", () => {
  const get = (as?: "admin-1" | "nurse-1" | "nurse-2" | "agency-a" | "agency-b", query = "") =>
    callJson(listTimesheets, "GET", `/api/timesheets${query}`, { as });

  it("gives the admin exactly the one filled, past shift", async () => {
    const { status, body, headers } = await get("admin-1");
    expect(status).toBe(200);
    expect(headers.get("X-Total-Count")).toBe("1");
    expect(body).toEqual({
      timesheets: [
        {
          shiftId: "shift-2",
          date: "2026-10-03",
          startTime: "07:00",
          endTime: "19:00",
          hours: 12,
          role: "LPN",
          nurseId: "nurse-1",
          nurseName: "Maria Lopez",
          agencyId: "agency-a",
          agencyName: "Sunrise Health Staffing",
        },
      ],
    });
  });

  it("computes night shifts as 12 hours", async () => {
    await db.execute(`update shifts set status = 'filled', claimed_by = 'nurse-2' where id = 'shift-3'`);
    const { body } = await get("nurse-2");
    expect(body).toMatchObject({ timesheets: [{ shiftId: "shift-3", hours: 12, startTime: "19:00", endTime: "07:00" }] });
  });

  it("counts a shift whose end time equals its start time as 24 hours", async () => {
    await db.execute(
      `insert into shifts (agency_id, role, date, start_time, end_time, status, claimed_by) values ('agency-b', 'RN', '2026-10-20', '08:00', '08:00', 'filled', 'nurse-2')`,
    );
    const { body } = await get("nurse-2");
    expect(body).toMatchObject({ timesheets: [{ hours: 24, startTime: "08:00", endTime: "08:00" }] });
  });

  it("scopes by role and filters for the admin", async () => {
    expect(await get("nurse-1")).toMatchObject({ body: { timesheets: [{ shiftId: "shift-2" }] } });
    expect((await get("nurse-2")).body).toEqual({ timesheets: [] });
    expect(await get("agency-a")).toMatchObject({ body: { timesheets: [{ shiftId: "shift-2" }] } });
    expect((await get("agency-b")).body).toEqual({ timesheets: [] });
    expect((await get("admin-1", "?agencyId=agency-b")).body).toEqual({ timesheets: [] });
    expect((await get("admin-1", "?nurseId=nurse-1")).headers.get("X-Total-Count")).toBe("1");
  });

  it("answers 401 with no token", async () => {
    expect((await get()).status).toBe(401);
  });
});

describe("GET /api/cancellations", () => {
  const get = (as?: "admin-1" | "nurse-1" | "nurse-2" | "agency-a" | "agency-b", query = "") =>
    callJson(listCancellations, "GET", `/api/cancellations${query}`, { as });

  const insert = async () => {
    await db.insert(cancellations).values([
      { shiftId: "shift-2", reason: "no-show", previousNurseId: "nurse-1", agencyId: "agency-a", cancelledBy: "agency-a" },
      { shiftId: "shift-3", reason: "advance", previousNurseId: "nurse-2", agencyId: "agency-b", cancelledBy: "admin-1" },
    ]);
  };

  it("scopes by role, newest first", async () => {
    await insert();
    const all = await get("admin-1");
    expect(all.headers.get("X-Total-Count")).toBe("2");
    expect((all.body as { cancellations: { shiftId: string }[] }).cancellations.map((c) => c.shiftId)).toEqual(["shift-3", "shift-2"]);
    expect(await get("agency-a")).toMatchObject({ body: { cancellations: [{ shiftId: "shift-2", reason: "no-show" }] } });
    expect(await get("agency-b")).toMatchObject({ body: { cancellations: [{ shiftId: "shift-3" }] } });
    expect(await get("nurse-1")).toMatchObject({ body: { cancellations: [{ previousNurseId: "nurse-1" }] } });
  });

  it("filters by shift and reason", async () => {
    await insert();
    expect((await get("admin-1", "?shiftId=shift-2")).headers.get("X-Total-Count")).toBe("1");
    expect((await get("admin-1", "?reason=advance")).body).toMatchObject({ cancellations: [{ shiftId: "shift-3" }] });
    expect((await get("admin-1", "?reason=nope")).status).toBe(400);
  });

  // PENDING.md item 3: the admin table marks shifts reopened by a cancel, with one call per page of shifts.
  it("takes a comma list of shift ids, so one call covers a page of shifts", async () => {
    await insert();
    const shiftIds = (body: unknown) => (body as { cancellations: { shiftId: string }[] }).cancellations.map((c) => c.shiftId);
    const both = await get("admin-1", "?shiftId=shift-1,shift-2,shift-3");
    expect(both.headers.get("X-Total-Count")).toBe("2");
    expect(shiftIds(both.body)).toEqual(["shift-3", "shift-2"]);
    expect(shiftIds((await get("admin-1", "?shiftId=%20shift-2%20,,")).body)).toEqual(["shift-2"]);
    expect(shiftIds((await get("admin-1", "?shiftId=shift-1,shift-99")).body)).toEqual([]);
  });

  it("keeps each role's scope when given a list of shift ids", async () => {
    await insert();
    expect(await get("agency-a", "?shiftId=shift-2,shift-3")).toMatchObject({ body: { cancellations: [{ shiftId: "shift-2" }] } });
    expect(await get("nurse-2", "?shiftId=shift-2,shift-3")).toMatchObject({ body: { cancellations: [{ shiftId: "shift-3" }] } });
  });

  it("answers 400 for more than 100 shift ids", async () => {
    const many = Array.from({ length: 101 }, (_, i) => `shift-${i + 1}`).join(",");
    expect(await get("admin-1", `?shiftId=${many}`)).toMatchObject({ status: 400, body: { error: "shiftId: must list at most 100 ids" } });
    const hundred = Array.from({ length: 100 }, (_, i) => `shift-${i + 1}`).join(",");
    expect((await get("admin-1", `?shiftId=${hundred}`)).status).toBe(200);
  });

  it("answers 401 with no token", async () => {
    expect((await get()).status).toBe(401);
  });
});

// ---- B3: search (`q`) and sort on our own lists ----

const tooLong = "a".repeat(101);

// B12: a cancellation keeps its shift's agency, so an agency's list reads one index and joins nothing. Search finds
// each row through its own fields and combines them, so a row that matches in several places still comes back once.
describe("B12: cancellations carry their agency, and search finds each row once", () => {
  const cancelAs = (id: string, as: "admin-1" | "nurse-1" | "agency-a", reason: "no-show" | "advance" = "no-show") =>
    callJson(cancelShift, "POST", `/api/shifts/${id}/cancel`, { as, params: { id }, body: { reason } });
  const list = (as: "admin-1" | "agency-a" | "agency-b", query = "") => callJson(listCancellations, "GET", `/api/cancellations${query}`, { as });
  const shiftIds = (body: unknown) => (body as { cancellations: { shiftId: string }[] }).cancellations.map((c) => c.shiftId);

  it("stores the agency of the shift on the row, whoever cancels", async () => {
    expect((await cancelAs("shift-2", "nurse-1")).status).toBe(200); // agency-a's shift, cancelled by the nurse who held it
    await db.update(shifts).set({ status: "filled", claimedBy: "nurse-2" }).where(eq(shifts.id, "shift-3")); // agency-b's shift
    expect((await cancelAs("shift-3", "admin-1", "advance")).status).toBe(200);
    expect((await claimShift_("shift-1")).status).toBe(200);
    expect((await cancelAs("shift-1", "agency-a")).status).toBe(200);

    const rows = await db.select().from(cancellations).orderBy(asc(cancellations.id));
    expect(rows.map((row) => [row.shiftId, row.agencyId, row.cancelledBy])).toEqual([
      ["shift-2", "agency-a", "nurse-1"],
      ["shift-3", "agency-b", "admin-1"],
      ["shift-1", "agency-a", "agency-a"],
    ]);
  });

  it("keeps every answer the same: an agency sees only its own cancellations, with the same fields", async () => {
    await cancelAs("shift-2", "nurse-1");
    await db.update(shifts).set({ status: "filled", claimedBy: "nurse-2" }).where(eq(shifts.id, "shift-3"));
    await cancelAs("shift-3", "admin-1", "advance");

    expect(shiftIds((await list("agency-a")).body)).toEqual(["shift-2"]);
    expect(shiftIds((await list("agency-b")).body)).toEqual(["shift-3"]);
    expect(shiftIds((await list("admin-1")).body)).toEqual(["shift-3", "shift-2"]);
    expect((await list("agency-a")).headers.get("X-Total-Count")).toBe("1");
    const [row] = ((await list("agency-a")).body as { cancellations: Record<string, unknown>[] }).cancellations;
    expect(Object.keys(row).sort()).toEqual(["cancelledBy", "createdAt", "id", "previousNurseId", "reason", "shiftId"]);
    // `q` stays inside the caller's scope: agency-b searching for agency-a's shift finds nothing.
    expect(shiftIds((await list("agency-b", "?q=shift-2")).body)).toEqual([]);
    expect(shiftIds((await list("agency-a", "?q=maria")).body)).toEqual(["shift-2"]);
  });

  it("returns a row once and counts it once when several fields match", async () => {
    const { body } = await uploadAs("nurse-1", form(PDF, "maria-nurse-1.pdf")); // the name, the nurse id and the file name all match
    const credentialId = (body as { id: string }).id;
    const { body: found, headers } = await callJson(listCredentials, "GET", "/api/credentials?q=nurse-1", { as: "admin-1" });
    const ids = (found as { credentials: { id: string }[] }).credentials.map((c) => c.id);
    expect(ids).toHaveLength(new Set(ids).size);
    expect(ids).toContain(credentialId);
    expect(headers.get("X-Total-Count")).toBe(String(ids.length));
    const named = await callJson(listCredentials, "GET", "/api/credentials?q=maria", { as: "admin-1" });
    expect((named.body as { credentials: { id: string }[] }).credentials.filter((c) => c.id === credentialId)).toHaveLength(1);
  });
});

describe("GET /api/credentials: q and sort", () => {
  const get = (as: "admin-1" | "nurse-1" | "nurse-2", query = "") => callJson(listCredentials, "GET", `/api/credentials${query}`, { as });
  const ids = (body: unknown) => (body as { credentials: { id: string }[] }).credentials.map((c) => c.id);

  it("finds credentials by nurse name, nurse id and file name, in any case and by part", async () => {
    await uploaded("nurse-1"); // cred-3, file license.pdf, Maria Lopez
    for (const [q, expected] of [
      ["MARIA", ["cred-3", "cred-1"]],
      ["opez", ["cred-3", "cred-1"]],
      ["nurse-2", ["cred-2"]],
      ["JAMES", ["cred-2"]],
      ["licen", ["cred-3"]],
      [".PDF", ["cred-3"]],
      ["nobody", []],
    ] as const) {
      const { body, headers } = await get("admin-1", `?q=${q}`);
      expect({ q, ids: ids(body) }).toEqual({ q, ids: [...expected] });
      expect(headers.get("X-Total-Count")).toBe(String(expected.length));
    }
  });

  it("answers exactly as before with no q or an empty q", async () => {
    await uploaded("nurse-1");
    const plain = await get("admin-1");
    expect(ids(plain.body)).toEqual(["cred-3", "cred-2", "cred-1"]);
    expect((await get("admin-1", "?q=&sort=")).body).toEqual(plain.body);
  });

  it("matches % and _ as plain characters", async () => {
    for (const q of ["%", "_", "cred_1", "m%a"]) expect(ids((await get("admin-1", `?q=${encodeURIComponent(q)}`)).body)).toEqual([]);
  });

  it("only searches inside the caller's own credentials", async () => {
    await uploaded("nurse-1");
    expect(ids((await get("nurse-2", "?q=maria")).body)).toEqual([]);
    expect(ids((await get("nurse-2", "?q=licen")).body)).toEqual([]);
    expect(ids((await get("nurse-1", "?q=james")).body)).toEqual([]);
    expect(ids((await get("nurse-1", "?q=maria")).body)).toEqual(["cred-3", "cred-1"]);
    expect(ids((await get("nurse-2", "?q=nurse-2")).body)).toEqual(["cred-2"]);
  });

  it("combines q with the filters", async () => {
    await uploaded("nurse-1");
    expect(ids((await get("admin-1", "?q=maria&status=pending")).body)).toEqual(["cred-3"]);
  });

  it("sorts by createdAt, expiresOn, nurseName and status, both ways", async () => {
    await uploaded("nurse-2"); // cred-3: pending, expires 2027-06-30, James Cook
    await db.update(credentials).set({ createdAt: new Date("2026-01-01T00:00:00Z") }).where(eq(credentials.id, "cred-1"));
    await db.update(credentials).set({ createdAt: new Date("2026-02-01T00:00:00Z") }).where(eq(credentials.id, "cred-2"));
    for (const [sort, expected] of [
      ["createdAt", ["cred-1", "cred-2", "cred-3"]],
      ["-createdAt", ["cred-3", "cred-2", "cred-1"]],
      ["expiresOn", ["cred-2", "cred-1", "cred-3"]],
      ["-expiresOn", ["cred-3", "cred-1", "cred-2"]],
      ["nurseName", ["cred-2", "cred-3", "cred-1"]],
      ["-nurseName", ["cred-1", "cred-3", "cred-2"]],
      ["status", ["cred-1", "cred-2", "cred-3"]],
      ["-status", ["cred-3", "cred-2", "cred-1"]],
    ] as const) {
      expect({ sort, ids: ids((await get("admin-1", `?sort=${sort}`)).body) }).toEqual({ sort, ids: [...expected] });
    }
  });

  it("keeps paging stable when rows sort the same", async () => {
    for (let i = 0; i < 5; i++) await uploaded(i % 2 ? "nurse-1" : "nurse-2");
    await db.insert(credentials).values(Array.from({ length: 8 }, () => ({ nurseId: "nurse-1", expiresOn: "2027-01-01", status: "approved" as const })));
    for (const sort of ["status", "-nurseName", "expiresOn", "createdAt"]) {
      const whole = ids((await get("admin-1", `?sort=${sort}&limit=100`)).body);
      const pages: string[] = [];
      for (let offset = 0; offset < whole.length; offset += 4) pages.push(...ids((await get("admin-1", `?sort=${sort}&limit=4&offset=${offset}`)).body));
      expect({ sort, pages }).toEqual({ sort, pages: whole });
      expect(new Set(whole).size).toBe(whole.length);
    }
  });

  it("answers 400 for a bad sort or a q over 100 characters", async () => {
    for (const sort of ["fileName", "--createdAt", "reason"]) {
      expect(await get("admin-1", `?sort=${sort}`)).toMatchObject({ status: 400, body: { error: "sort: must be one of createdAt, expiresOn, nurseName, status" } });
      expect((await get("nurse-1", `?sort=${sort}`)).status).toBe(400);
    }
    expect((await get("admin-1", `?q=${tooLong}`)).status).toBe(400);
  });
});

describe("GET /api/audit-log: q and sort", () => {
  const get = (query = "") => callJson(listAudit, "GET", `/api/audit-log${query}`, { as: "admin-1" });
  const entries = (body: unknown) => (body as { entries: { id: number; action: string; actorName: string | null; target: string | null }[] }).entries;

  const fill = async () => {
    await db.insert(auditLog).values([
      { actorId: "nurse-1", action: "shift.claim", outcome: "ok", target: "shift-2", detail: { secret: "zebra" }, createdAt: new Date("2026-11-01T10:00:00Z") },
      { actorId: "agency-a", action: "shift.post", outcome: "ok", target: "shift-4", createdAt: new Date("2026-11-02T10:00:00Z") },
      { actorId: "nurse-2", action: "credential.upload", outcome: "ok", target: "cred-3", createdAt: new Date("2026-11-03T10:00:00Z") },
      { actorId: null, action: "POST /api/auth/login", outcome: "denied", target: null, createdAt: new Date("2026-11-04T10:00:00Z") },
    ]);
  };

  it("finds entries by actor name, action and target, in any case and by part", async () => {
    await fill();
    for (const [q, expected] of [
      ["MARIA", ["shift.claim"]],
      ["sunrise", ["shift.post"]],
      ["shift.", ["shift.post", "shift.claim"]],
      ["LOGIN", ["POST /api/auth/login"]],
      ["cred-3", ["credential.upload"]],
      ["shift-4", ["shift.post"]],
      ["nobody", []],
    ] as const) {
      const { body, headers } = await get(`?q=${encodeURIComponent(q)}`);
      expect({ q, actions: entries(body).map((e) => e.action) }).toEqual({ q, actions: [...expected] });
      expect(headers.get("X-Total-Count")).toBe(String(expected.length));
    }
  });

  it("does not search the detail", async () => {
    await fill();
    expect(entries((await get("?q=zebra")).body)).toEqual([]);
  });

  it("answers as before with no q, and matches % and _ as plain characters", async () => {
    await fill();
    const plain = await get();
    expect(entries(plain.body).map((e) => e.action)).toEqual(["POST /api/auth/login", "credential.upload", "shift.post", "shift.claim"]);
    expect((await get("?q=&sort=")).body).toEqual(plain.body);
    for (const q of ["%", "_", "shift_", "s%m"]) expect(entries((await get(`?q=${encodeURIComponent(q)}`)).body)).toEqual([]);
  });

  it("combines q with the other filters", async () => {
    await fill();
    expect(entries((await get("?q=login&outcome=ok")).body)).toEqual([]);
    expect(entries((await get("?q=login&outcome=denied")).body)).toHaveLength(1);
  });

  it("sorts by createdAt, action and actorName, both ways", async () => {
    await fill();
    const actions = async (sort: string) => entries((await get(`?sort=${sort}`)).body).map((e) => e.action);
    expect(await actions("createdAt")).toEqual(["shift.claim", "shift.post", "credential.upload", "POST /api/auth/login"]);
    expect(await actions("-createdAt")).toEqual(["POST /api/auth/login", "credential.upload", "shift.post", "shift.claim"]);
    expect(await actions("action")).toEqual(["POST /api/auth/login", "credential.upload", "shift.claim", "shift.post"]);
    expect(await actions("-action")).toEqual(["shift.post", "shift.claim", "credential.upload", "POST /api/auth/login"]);
    // James Cook, Maria Lopez, Sunrise Health Staffing; the failed login has no actor and sorts last (first when descending).
    expect(await actions("actorName")).toEqual(["credential.upload", "shift.claim", "shift.post", "POST /api/auth/login"]);
    expect(await actions("-actorName")).toEqual(["POST /api/auth/login", "shift.post", "shift.claim", "credential.upload"]);
  });

  it("keeps paging stable when many rows sort the same", async () => {
    await db.insert(auditLog).values(Array.from({ length: 25 }, () => ({ actorId: "nurse-1", action: "shift.claim", outcome: "ok" as const, target: "shift-1" })));
    for (const sort of ["action", "-actorName", "createdAt"]) {
      const whole = entries((await get(`?sort=${sort}&limit=100`)).body).map((e) => e.id);
      const pages: number[] = [];
      for (let offset = 0; offset < whole.length; offset += 10) pages.push(...entries((await get(`?sort=${sort}&limit=10&offset=${offset}`)).body).map((e) => e.id));
      expect({ sort, pages }).toEqual({ sort, pages: whole });
      expect(new Set(whole).size).toBe(25);
    }
  });

  it("answers 400 for a bad sort or a q over 100 characters", async () => {
    expect(await get("?sort=target")).toMatchObject({ status: 400, body: { error: "sort: must be one of createdAt, action, actorName" } });
    expect((await get(`?q=${tooLong}`)).status).toBe(400);
  });
});

describe("GET /api/timesheets: q and sort", () => {
  const get = (as: "admin-1" | "nurse-1" | "nurse-2" | "agency-a" | "agency-b", query = "") =>
    callJson(listTimesheets, "GET", `/api/timesheets${query}`, { as });
  const ids = (body: unknown) => (body as { timesheets: { shiftId: string }[] }).timesheets.map((t) => t.shiftId);

  /** shift-2 (Maria, Sunrise, LPN, 12 h, Oct 3) plus shift-3 (James, Metro, RN, 3 h, Oct 4) plus shift-1 (James, Sunrise, RN, 8 h, Oct 2). */
  const fill = async () => {
    await db.execute(`update shifts set status = 'filled', claimed_by = 'nurse-2', end_time = '22:00' where id = 'shift-3'`);
    await db.execute(`update shifts set status = 'filled', claimed_by = 'nurse-2', start_time = '07:00', end_time = '15:00' where id = 'shift-1'`);
  };

  it("finds rows by shift id, role, nurse name and agency name, in any case and by part", async () => {
    await fill();
    for (const [q, expected] of [
      ["SHIFT-3", ["shift-3"]],
      ["ift-2", ["shift-2"]],
      ["lpn", ["shift-2"]],
      ["maria", ["shift-2"]],
      ["COOK", ["shift-1", "shift-3"]],
      ["metro", ["shift-3"]],
      ["sunrise", ["shift-1", "shift-2"]],
      ["nobody", []],
    ] as const) {
      const { body, headers } = await get("admin-1", `?q=${q}`);
      expect({ q, ids: ids(body) }).toEqual({ q, ids: [...expected] });
      expect(headers.get("X-Total-Count")).toBe(String(expected.length));
    }
  });

  it("answers as before with no q (date, then start time), and treats % and _ as plain characters", async () => {
    await fill();
    expect(ids((await get("admin-1")).body)).toEqual(["shift-1", "shift-2", "shift-3"]);
    expect((await get("admin-1", "?q=&sort=")).body).toEqual((await get("admin-1")).body);
    for (const q of ["%", "_", "shift_1", "m%a"]) expect(ids((await get("admin-1", `?q=${encodeURIComponent(q)}`)).body)).toEqual([]);
  });

  it("only searches inside the caller's scope", async () => {
    await fill();
    expect(ids((await get("nurse-1", "?q=cook")).body)).toEqual([]);
    expect(ids((await get("nurse-1", "?q=sunrise")).body)).toEqual(["shift-2"]);
    expect(ids((await get("agency-b", "?q=sunrise")).body)).toEqual([]);
    expect(ids((await get("agency-b", "?q=cook")).body)).toEqual(["shift-3"]);
    expect(ids((await get("agency-a", "?q=metro")).body)).toEqual([]);
  });

  it("sorts by date, hours, nurseName and agencyName, both ways", async () => {
    await fill();
    for (const [sort, expected] of [
      ["date", ["shift-1", "shift-2", "shift-3"]],
      ["-date", ["shift-3", "shift-2", "shift-1"]],
      ["hours", ["shift-3", "shift-1", "shift-2"]],
      ["-hours", ["shift-2", "shift-1", "shift-3"]],
      ["nurseName", ["shift-1", "shift-3", "shift-2"]],
      ["-nurseName", ["shift-2", "shift-3", "shift-1"]],
      ["agencyName", ["shift-3", "shift-1", "shift-2"]],
      ["-agencyName", ["shift-2", "shift-1", "shift-3"]],
    ] as const) {
      expect({ sort, ids: ids((await get("admin-1", `?sort=${sort}`)).body) }).toEqual({ sort, ids: [...expected] });
    }
  });

  it("keeps paging stable when rows sort the same", async () => {
    // One nurse cannot hold overlapping shifts (rule 23), so each row gets its own day; hours, nurse and agency still tie.
    await db.insert(shifts).values(Array.from({ length: 9 }, (_, i) => ({ agencyId: "agency-b", role: "RN", date: `2026-09-0${i + 1}`, startTime: "07:00", endTime: "19:00", status: "filled" as const, claimedBy: "nurse-2" })));
    for (const sort of ["hours", "-nurseName", "agencyName", "date"]) {
      const whole = ids((await get("admin-1", `?sort=${sort}&limit=100`)).body);
      const pages: string[] = [];
      for (let offset = 0; offset < whole.length; offset += 3) pages.push(...ids((await get("admin-1", `?sort=${sort}&limit=3&offset=${offset}`)).body));
      expect({ sort, pages }).toEqual({ sort, pages: whole });
      expect(new Set(whole).size).toBe(whole.length);
    }
  });

  it("answers 400 for a bad sort or a q over 100 characters", async () => {
    expect(await get("admin-1", "?sort=role")).toMatchObject({ status: 400, body: { error: "sort: must be one of date, hours, nurseName, agencyName" } });
    expect((await get("nurse-1", `?q=${tooLong}`)).status).toBe(400);
  });
});

describe("GET /api/cancellations: q and sort", () => {
  const get = (as: "admin-1" | "nurse-1" | "nurse-2" | "agency-a" | "agency-b", query = "") =>
    callJson(listCancellations, "GET", `/api/cancellations${query}`, { as });
  const ids = (body: unknown) => (body as { cancellations: { shiftId: string }[] }).cancellations.map((c) => c.shiftId);

  const insert = () =>
    db.insert(cancellations).values([
      { shiftId: "shift-2", reason: "no-show", previousNurseId: "nurse-1", agencyId: "agency-a", cancelledBy: "agency-a", createdAt: new Date("2026-11-01T10:00:00Z") },
      { shiftId: "shift-3", reason: "advance", previousNurseId: "nurse-2", agencyId: "agency-b", cancelledBy: "admin-1", createdAt: new Date("2026-11-02T10:00:00Z") },
      { shiftId: "shift-1", reason: "advance", previousNurseId: "nurse-2", agencyId: "agency-a", cancelledBy: "admin-1", createdAt: new Date("2026-11-03T10:00:00Z") },
    ]);

  it("finds rows by shift id and by the previous nurse's name, in any case and by part", async () => {
    await insert();
    for (const [q, expected] of [
      ["SHIFT-3", ["shift-3"]],
      ["ift-2", ["shift-2"]],
      ["maria", ["shift-2"]],
      ["COOK", ["shift-1", "shift-3"]],
      ["alex", []], // the admin who cancelled is not searched
      ["nobody", []],
    ] as const) {
      const { body, headers } = await get("admin-1", `?q=${q}`);
      expect({ q, ids: ids(body) }).toEqual({ q, ids: [...expected] });
      expect(headers.get("X-Total-Count")).toBe(String(expected.length));
    }
  });

  it("answers as before with no q, and treats % and _ as plain characters", async () => {
    await insert();
    expect(ids((await get("admin-1")).body)).toEqual(["shift-1", "shift-3", "shift-2"]);
    expect((await get("admin-1", "?q=&sort=")).body).toEqual((await get("admin-1")).body);
    for (const q of ["%", "_", "shift_1", "m%a"]) expect(ids((await get("admin-1", `?q=${encodeURIComponent(q)}`)).body)).toEqual([]);
  });

  it("only searches inside the caller's scope", async () => {
    await insert();
    expect(ids((await get("nurse-1", "?q=cook")).body)).toEqual([]);
    expect(ids((await get("nurse-1", "?q=maria")).body)).toEqual(["shift-2"]);
    expect(ids((await get("agency-a", "?q=cook")).body)).toEqual(["shift-1"]);
    expect(ids((await get("agency-b", "?q=shift-2")).body)).toEqual([]);
  });

  it("sorts by createdAt, shiftId and reason, both ways", async () => {
    await insert();
    for (const [sort, expected] of [
      ["createdAt", ["shift-2", "shift-3", "shift-1"]],
      ["-createdAt", ["shift-1", "shift-3", "shift-2"]],
      ["shiftId", ["shift-1", "shift-2", "shift-3"]],
      ["-shiftId", ["shift-3", "shift-2", "shift-1"]],
      // advance (shift-3, shift-1) before no-show (shift-2). Ties fall back to the row id, oldest first.
      ["reason", ["shift-3", "shift-1", "shift-2"]],
      ["-reason", ["shift-2", "shift-1", "shift-3"]],
    ] as const) {
      expect({ sort, ids: ids((await get("admin-1", `?sort=${sort}`)).body) }).toEqual({ sort, ids: [...expected] });
    }
  });

  it("keeps paging stable when rows sort the same", async () => {
    await db.insert(cancellations).values(Array.from({ length: 12 }, () => ({ shiftId: "shift-2", reason: "advance" as const, previousNurseId: "nurse-1", agencyId: "agency-a", cancelledBy: "admin-1" })));
    const idsOf = (body: unknown) => (body as { cancellations: { id: number }[] }).cancellations.map((c) => c.id);
    for (const sort of ["reason", "-shiftId", "createdAt"]) {
      const whole = idsOf((await get("admin-1", `?sort=${sort}&limit=100`)).body);
      const pages: number[] = [];
      for (let offset = 0; offset < whole.length; offset += 5) pages.push(...idsOf((await get("admin-1", `?sort=${sort}&limit=5&offset=${offset}`)).body));
      expect({ sort, pages }).toEqual({ sort, pages: whole });
      expect(new Set(whole).size).toBe(12);
    }
  });

  it("answers 400 for a bad sort or a q over 100 characters", async () => {
    expect(await get("admin-1", "?sort=previousNurseId")).toMatchObject({ status: 400, body: { error: "sort: must be one of createdAt, shiftId, reason" } });
    expect((await get("nurse-1", `?q=${tooLong}`)).status).toBe(400);
  });
});

describe("audit rows for bad input and unknown ids (signed in only)", () => {
  const rows = () =>
    db
      .select({ actorId: auditLog.actorId, action: auditLog.action, outcome: auditLog.outcome, detail: auditLog.detail })
      .from(auditLog);

  it("writes one denied row for a 404 on claiming an unknown shift", async () => {
    const id = "shift-999";
    const { status } = await callJson(claimShift, "POST", `/api/shifts/${id}/claim`, { as: "nurse-1", params: { id } });
    expect(status).toBe(404);
    expect(await rows()).toEqual([
      {
        actorId: "nurse-1",
        action: "POST /api/shifts/shift-999/claim",
        outcome: "denied",
        detail: { status: 404, reason: "Shift not found" },
      },
    ]);
  });

  it("writes one denied row for a 400 on a bad new shift", async () => {
    const { status } = await callJson(postShift, "POST", "/api/shifts", { as: "agency-a", body: { role: "RN" } });
    expect(status).toBe(400);
    expect(await rows()).toEqual([
      { actorId: "agency-a", action: "POST /api/shifts", outcome: "denied", detail: { status: 400, reason: expect.any(String) } },
    ]);
  });

  it("writes one row for a 400 that comes from Postgres refusing a value", async () => {
    const body = { role: "RN", date: "0000-01-01", startTime: "07:00", endTime: "19:00" };
    const { status } = await callJson(postShift, "POST", "/api/shifts", { as: "agency-a", body });
    expect(status).toBe(400);
    expect(await rows()).toEqual([
      { actorId: "agency-a", action: "POST /api/shifts", outcome: "denied", detail: { status: 400, reason: "Invalid input" } },
    ]);
  });

  it("writes nothing without a valid token, and nothing for a wrong method", async () => {
    const id = "shift-999";
    expect((await call(claimShift, "POST", `/api/shifts/${id}/claim`, { params: { id } })).status).toBe(401);
    const bad = new Request("http://test/api/shifts/shift-999/claim", { method: "POST", headers: { authorization: "Bearer nope" } });
    expect((await claimShift(bad, { params: Promise.resolve({ id }) })).status).toBe(401);
    expect((await call(postShift, "POST", "/api/shifts", { body: { role: "RN" } })).status).toBe(401);
    expect(deleteShifts().status).toBe(405);
    expect(await rows()).toEqual([]);
  });

  it("still writes exactly one row for a 403 and for a 409", async () => {
    await callJson(postShift, "POST", "/api/shifts", { as: "nurse-1", body: { role: "RN" } }); // 403, role
    expect(await rows()).toHaveLength(1);
    const id = "shift-2"; // nurse-1 already holds it
    expect((await callJson(claimShift, "POST", `/api/shifts/${id}/claim`, { as: "nurse-1", params: { id } })).status).toBe(409);
    expect(await rows()).toHaveLength(2);
  });
});

describe("GET /api/me", () => {
  const NOT_SIGNED_IN = { status: 401, body: { error: "Not signed in" } };
  const withToken = (token: string) =>
    me(new Request("http://test/api/me", { headers: { authorization: `Bearer ${token}` } }));

  it.each([
    ["nurse-1", { id: "nurse-1", name: "Maria Lopez", role: "nurse" }],
    ["agency-a", { id: "agency-a", name: "Sunrise Health Staffing", role: "agency" }],
    ["admin-1", { id: "admin-1", name: "Alex Kim", role: "admin" }],
  ] as const)("answers %s with exactly { id, name, role }", async (as, user) => {
    const response = await callJson(me, "GET", "/api/me", { as });
    expect(response).toMatchObject({ status: 200 });
    expect(response.body).toEqual(user);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("answers the same user that login returned, for the login token", async () => {
    const { body } = await callJson(login, "POST", "/api/auth/login", {
      body: { email: "maria.lopez@example.com", password: "Trial2026!" },
    });
    const { token, user } = body as { token: string; user: unknown };
    const response = await withToken(token);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(user);
  });

  it("answers 401 with no token, a tampered token or an expired token", async () => {
    expect(await callJson(me, "GET", "/api/me")).toMatchObject(NOT_SIGNED_IN);

    const { body } = await callJson(login, "POST", "/api/auth/login", {
      body: { email: "maria.lopez@example.com", password: "Trial2026!" },
    });
    const [header, , signature] = (body as { token: string }).token.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "admin-1", name: "Alex Kim", role: "admin" })).toString("base64url");
    const tampered = await withToken(`${header}.${forged}.${signature}`);
    expect({ status: tampered.status, body: await tampered.json() }).toMatchObject(NOT_SIGNED_IN);

    const expiredToken = await new SignJWT({ name: "Maria Lopez", role: "nurse" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("nurse-1")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 13 * 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(new TextEncoder().encode(process.env.JWT_SECRET));
    const expired = await withToken(expiredToken);
    expect({ status: expired.status, body: await expired.json() }).toMatchObject(NOT_SIGNED_IN);
  });

  it("answers 405 to other methods", async () => {
    const response = postMe();
    expect({ status: response.status, body: await response.json() }).toEqual({ status: 405, body: { error: "Method not allowed" } });
  });

  it("writes no audit row, since it only reads", async () => {
    const before = (await db.select().from(auditLog)).length;
    await callJson(me, "GET", "/api/me", { as: "nurse-1" });
    await callJson(me, "GET", "/api/me");
    expect((await db.select().from(auditLog)).length).toBe(before);
  });
});

describe("B13: a search inside a scope answers as before", () => {
  type Caller = "admin-1" | "agency-a" | "agency-b" | "nurse-1" | "nurse-2";
  const shiftIdsOf = (body: unknown) => (body as { shifts: { id: string }[] }).shifts.map((shift) => shift.id);
  const agencyShifts = (as: Caller, agencyId: string, q: string) =>
    callJson(listAgencyShifts, "GET", `/api/agencies/${agencyId}/shifts?q=${encodeURIComponent(q)}`, { as, params: { agencyId } });
  const timesheets = (as: Caller, q: string) => callJson(listTimesheets, "GET", `/api/timesheets?q=${encodeURIComponent(q)}`, { as });
  const ownCredentials = (as: Caller, q: string) => callJson(listCredentials, "GET", `/api/credentials?q=${encodeURIComponent(q)}`, { as });
  const ids = (body: unknown, key: "timesheets" | "credentials") =>
    (body as Record<string, { shiftId?: string; id?: string }[]>)[key].map((row) => row.shiftId ?? row.id);

  it("an agency's shifts: only its own rows, and none for text that only another agency's shifts match", async () => {
    // Seed: shift-1 (agency-a, RN), shift-2 (agency-a, LPN), shift-3 (agency-b, RN).
    expect(shiftIdsOf((await agencyShifts("agency-a", "agency-a", "rn")).body)).toEqual(["shift-1"]);
    expect(shiftIdsOf((await agencyShifts("agency-a", "agency-a", "lpn")).body)).toEqual(["shift-2"]);
    expect(shiftIdsOf((await agencyShifts("agency-b", "agency-b", "rn")).body)).toEqual(["shift-3"]);
    expect(shiftIdsOf((await agencyShifts("agency-b", "agency-b", "lpn")).body)).toEqual([]); // only agency-a has an LPN shift
    expect(shiftIdsOf((await agencyShifts("admin-1", "agency-b", "lpn")).body)).toEqual([]);
    // By the agency's own name: every one of its shifts, and nothing from the other agency.
    expect(shiftIdsOf((await agencyShifts("agency-a", "agency-a", "sunrise")).body)).toEqual(["shift-1", "shift-2"]);
    expect(shiftIdsOf((await agencyShifts("agency-a", "agency-a", "metro")).body)).toEqual([]);
    expect(shiftIdsOf((await agencyShifts("agency-a", "agency-a", "shift-3")).body)).toEqual([]);
    expect(shiftIdsOf((await agencyShifts("agency-a", "agency-a", "shift-1")).body)).toEqual(["shift-1"]);
  });

  it("a nurse's timesheets and credentials", async () => {
    expect(ids((await timesheets("nurse-1", "lpn")).body, "timesheets")).toEqual(["shift-2"]);
    expect(ids((await timesheets("nurse-1", "rn")).body, "timesheets")).toEqual([]); // the RN shifts are open
    expect(ids((await timesheets("nurse-2", "lpn")).body, "timesheets")).toEqual([]);
    expect(ids((await timesheets("nurse-1", "sunrise")).body, "timesheets")).toEqual(["shift-2"]);
    expect(ids((await timesheets("agency-a", "maria")).body, "timesheets")).toEqual(["shift-2"]);
    expect(ids((await timesheets("agency-b", "maria")).body, "timesheets")).toEqual([]);
    // Seed credentials have no file name, so only the nurse's id and name match; another nurse's text never does.
    expect(ids((await ownCredentials("nurse-1", "maria")).body, "credentials")).toEqual(["cred-1"]);
    expect(ids((await ownCredentials("nurse-1", "nurse-2")).body, "credentials")).toEqual([]);
    expect(ids((await ownCredentials("nurse-2", "maria")).body, "credentials")).toEqual([]);
  });

  it("a nurse's and an agency's cancellations", async () => {
    await callJson(cancelShift, "POST", "/api/shifts/shift-2/cancel", { as: "nurse-1", params: { id: "shift-2" }, body: { reason: "no-show" } });
    const list = (as: Caller, q: string) => callJson(listCancellations, "GET", `/api/cancellations?q=${encodeURIComponent(q)}`, { as });
    const found = (body: unknown) => (body as { cancellations: { shiftId: string }[] }).cancellations.map((c) => c.shiftId);
    expect(found((await list("agency-a", "shift-2")).body)).toEqual(["shift-2"]);
    expect(found((await list("agency-a", "maria")).body)).toEqual(["shift-2"]);
    expect(found((await list("nurse-1", "shift-2")).body)).toEqual(["shift-2"]);
    expect(found((await list("agency-b", "shift-2")).body)).toEqual([]);
    expect(found((await list("agency-b", "maria")).body)).toEqual([]);
    expect(found((await list("nurse-2", "shift-2")).body)).toEqual([]);
  });
});
