import { eq } from "drizzle-orm";
import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { auditLog, cancellations, credentials } from "@/db/schema";
import { call, callJson } from "./api";
import { GET as listAudit } from "@/app/api/audit-log/route";
import { GET as listCancellations } from "@/app/api/cancellations/route";
import { GET as getFile } from "@/app/api/credentials/[id]/file/route";
import { POST as review } from "@/app/api/credentials/[id]/review/route";
import { GET as listCredentials, POST as upload } from "@/app/api/credentials/route";
import { POST as claimShift } from "@/app/api/shifts/[id]/claim/route";
import { DELETE as deleteShifts, POST as postShift } from "@/app/api/shifts/route";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as me, POST as postMe } from "@/app/api/me/route";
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
      { shiftId: "shift-2", reason: "no-show", previousNurseId: "nurse-1", cancelledBy: "agency-a" },
      { shiftId: "shift-3", reason: "advance", previousNurseId: "nurse-2", cancelledBy: "admin-1" },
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

  it("answers 401 with no token", async () => {
    expect((await get()).status).toBe(401);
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
