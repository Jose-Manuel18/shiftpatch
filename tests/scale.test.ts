// F20: the optional parameters and headers added for 10,000 nurses, 10,000 agencies and several admins. Each one is opt-in, so
// every answer without it is unchanged (the spec's routes above all), and each one keeps the visibility rules of B14.

import { describe, expect, it } from "vitest";
import { GET as agencyShifts } from "@/app/api/agencies/[agencyId]/shifts/route";
import { GET as auditList } from "@/app/api/audit-log/route";
import { GET as cancellationList } from "@/app/api/cancellations/route";
import { GET as credentialList } from "@/app/api/credentials/route";
import { GET as emailList } from "@/app/api/emails/route";
import { GET as shiftList } from "@/app/api/shifts/route";
import { GET as timesheetList } from "@/app/api/timesheets/route";
import { db } from "@/db/client";
import { auditLog, cancellations, credentials, emailLog, shifts } from "@/db/schema";
import { callJson, type SeedUser } from "./api";

type Handler = Parameters<typeof callJson>[0];
const get = (handler: Handler, path: string, as: SeedUser) => callJson(handler, "GET", path, { as });
const ids = (body: unknown, key: string) => ((body as Record<string, { id: string }[]>)[key] ?? []).map((row) => row.id);

describe("includeCounts=1: the filter's numbers in the same answer", () => {
  it("credentials: every status and all, with the same scope and search, and no counts without the parameter", async () => {
    await db.insert(credentials).values([
      { id: "cred-p1", nurseId: "nurse-1", expiresOn: "2027-06-01", status: "pending" },
      { id: "cred-r1", nurseId: "nurse-2", expiresOn: "2027-06-01", status: "rejected" },
    ]);
    const plain = await get(credentialList, "/api/credentials?status=pending", "admin-1");
    expect(Object.keys(plain.body as object)).toEqual(["credentials"]);

    const counted = await get(credentialList, "/api/credentials?status=pending&includeCounts=1", "admin-1");
    expect(counted.body).toMatchObject({ counts: { all: 4, pending: 1, approved: 2, rejected: 1 } });
    // The rows are still the filtered page, and X-Total-Count is still the filtered total.
    expect(ids(counted.body, "credentials")).toEqual(["cred-p1"]);
    expect(counted.headers.get("X-Total-Count")).toBe("1");

    expect((await get(credentialList, "/api/credentials?includeCounts=1&q=james", "admin-1")).body).toMatchObject({ counts: { all: 2, approved: 1, rejected: 1, pending: 0 } });
    // A nurse's counts are their own.
    expect((await get(credentialList, "/api/credentials?includeCounts=1", "nurse-1")).body).toMatchObject({ counts: { all: 2, approved: 1, pending: 1, rejected: 0 } });
  });

  it("cancellations, audit log and emails: by reason, outcome and kind", async () => {
    await db.insert(cancellations).values([
      { shiftId: "shift-1", reason: "advance", previousNurseId: "nurse-1", agencyId: "agency-a", cancelledBy: "nurse-1" },
      { shiftId: "shift-3", reason: "no-show", previousNurseId: "nurse-2", agencyId: "agency-b", cancelledBy: "admin-1" },
    ]);
    expect((await get(cancellationList, "/api/cancellations?includeCounts=1&reason=advance", "admin-1")).body).toMatchObject({ counts: { all: 2, advance: 1, "no-show": 1 } });
    expect((await get(cancellationList, "/api/cancellations?includeCounts=1", "agency-b")).body).toMatchObject({ counts: { all: 1, advance: 0, "no-show": 1 } });

    await db.insert(auditLog).values([
      { actorId: "nurse-1", action: "shift.claim", outcome: "ok", target: "shift-1" },
      { actorId: "nurse-2", action: "POST /api/shifts/shift-1/claim", outcome: "denied" },
    ]);
    expect((await get(auditList, "/api/audit-log?includeCounts=1&outcome=denied", "admin-1")).body).toMatchObject({ counts: { all: 2, ok: 1, denied: 1 } });

    await db.insert(emailLog).values([
      { recipientId: "nurse-1", recipientAddress: "maria.lopez@example.com", kind: "shift-claimed", subject: "s", body: "b", shiftId: "shift-2", status: "held", reason: "reserved-address" },
      { recipientId: "nurse-2", recipientAddress: "james.cook@example.com", kind: "credential-reviewed", subject: "s", body: "b", credentialId: "cred-2", status: "sent" },
    ]);
    const emails = await get(emailList, "/api/emails?includeCounts=1&status=held", "admin-1");
    expect(emails.body).toMatchObject({ counts: { all: 1, "shift-claimed": 1, "shift-cancelled": 0, "credential-reviewed": 0 }, mode: "log-only" });
  });

  it("refuses a value that is not a yes or a no", async () => {
    expect((await get(credentialList, "/api/credentials?includeCounts=maybe", "admin-1")).status).toBe(400);
  });
});

describe("credentials: a nurse may narrow their own by status (F20, the standing line)", () => {
  it("answers the latest approved one, and still only theirs", async () => {
    await db.insert(credentials).values([
      { id: "cred-a2", nurseId: "nurse-1", expiresOn: "2028-01-01", status: "approved" },
      { id: "cred-x", nurseId: "nurse-2", expiresOn: "2029-01-01", status: "approved" },
    ]);
    const { body } = await get(credentialList, "/api/credentials?status=approved&sort=-expiresOn&limit=1", "nurse-1");
    expect(ids(body, "credentials")).toEqual(["cred-a2"]);
    expect(ids((await get(credentialList, "/api/credentials?status=approved&nurseId=nurse-2", "nurse-1")).body, "credentials")).toEqual(["cred-a2", "cred-1"]);
  });
});

describe("cancellations: the admin's nurseId and agencyId filters (F20)", () => {
  it("narrows for the admin, and is ignored for anyone else's own scope", async () => {
    await db.insert(cancellations).values([
      { shiftId: "shift-1", reason: "advance", previousNurseId: "nurse-1", agencyId: "agency-a", cancelledBy: "nurse-1" },
      { shiftId: "shift-3", reason: "no-show", previousNurseId: "nurse-2", agencyId: "agency-b", cancelledBy: "admin-1" },
    ]);
    const shiftIds = (body: unknown) => (body as { cancellations: { shiftId: string }[] }).cancellations.map((row) => row.shiftId);
    expect(shiftIds((await get(cancellationList, "/api/cancellations?nurseId=nurse-2", "admin-1")).body)).toEqual(["shift-3"]);
    expect(shiftIds((await get(cancellationList, "/api/cancellations?agencyId=agency-a", "admin-1")).body)).toEqual(["shift-1"]);
    expect(shiftIds((await get(cancellationList, "/api/cancellations?agencyId=agency-a&nurseId=nurse-2", "admin-1")).body)).toEqual([]);
    // An agency cannot reach another agency's cancellations by naming it: its own scope wins.
    expect(shiftIds((await get(cancellationList, "/api/cancellations?agencyId=agency-b", "agency-a")).body)).toEqual(["shift-1"]);
    expect(shiftIds((await get(cancellationList, "/api/cancellations?nurseId=nurse-1", "nurse-2")).body)).toEqual(["shift-3"]);
  });
});

describe("audit log: the action filter (F20)", () => {
  it("matches one action exactly, and an empty one is no filter", async () => {
    await db.insert(auditLog).values([
      { actorId: "nurse-1", action: "shift.claim", outcome: "ok", target: "shift-1" },
      { actorId: "agency-a", action: "shift.post", outcome: "ok", target: "shift-4" },
      { actorId: "agency-a", action: "shift.posted.extra", outcome: "ok" },
    ]);
    const actions = (body: unknown) => (body as { entries: { action: string }[] }).entries.map((row) => row.action);
    expect(actions((await get(auditList, "/api/audit-log?action=shift.post", "admin-1")).body)).toEqual(["shift.post"]);
    expect(actions((await get(auditList, "/api/audit-log?action=", "admin-1")).body)).toHaveLength(3);
    expect((await get(auditList, `/api/audit-log?action=${"a".repeat(101)}`, "admin-1")).status).toBe(400);
  });
});

describe("shift search by the nurse's name (F20)", () => {
  const shiftIds = (body: unknown) => ids(body, "shifts");

  it("finds a shift by its nurse's name for the admin, on every list", async () => {
    expect(shiftIds((await get(shiftList, "/api/shifts?q=maria", "admin-1")).body)).toEqual(["shift-2"]);
    const response = await callJson(agencyShifts, "GET", "/api/agencies/agency-a/shifts?q=maria", { as: "admin-1", params: { agencyId: "agency-a" } });
    expect(shiftIds(response.body)).toEqual(["shift-2"]);
  });

  it("finds it for an agency inside its own list, where it already sees its nurses' names", async () => {
    const response = await callJson(agencyShifts, "GET", "/api/agencies/agency-a/shifts?q=lopez", { as: "agency-a", params: { agencyId: "agency-a" } });
    expect(shiftIds(response.body)).toEqual(["shift-2"]);
  });

  it("never for a nurse, or an agency on the marketplace list: the name would say who holds another agency's shift", async () => {
    expect(shiftIds((await get(shiftList, "/api/shifts?q=maria", "nurse-2")).body)).toEqual([]);
    expect(shiftIds((await get(shiftList, "/api/shifts?q=maria", "agency-b")).body)).toEqual([]);
    expect(shiftIds((await get(shiftList, "/api/shifts?q=maria", "agency-a")).body)).toEqual([]);
  });

  it("leaves the spec's lists untouched when q is not given", async () => {
    expect(shiftIds((await get(shiftList, "/api/shifts", "nurse-1")).body)).toEqual(["shift-1", "shift-2", "shift-3"]);
  });
});

describe("shift lists: the role filter (F20)", () => {
  it("matches one role exactly, in any case, on both lists; an empty one is no filter", async () => {
    const shiftIds = (body: unknown) => ids(body, "shifts");
    expect(shiftIds((await get(shiftList, "/api/shifts?role=rn", "nurse-1")).body)).toEqual(["shift-1", "shift-3"]);
    expect(shiftIds((await get(shiftList, "/api/shifts?role=LPN&status=filled", "admin-1")).body)).toEqual(["shift-2"]);
    expect(shiftIds((await get(shiftList, "/api/shifts?role=R", "admin-1")).body)).toEqual([]);
    expect(shiftIds((await get(shiftList, "/api/shifts?role=", "admin-1")).body)).toEqual(["shift-1", "shift-2", "shift-3"]);
    const agency = await callJson(agencyShifts, "GET", "/api/agencies/agency-a/shifts?role=Rn", { as: "agency-a", params: { agencyId: "agency-a" } });
    expect(shiftIds(agency.body)).toEqual(["shift-1"]);
    expect((await get(shiftList, `/api/shifts?role=${"x".repeat(21)}`, "admin-1")).status).toBe(400);
  });
});

describe("timesheets: X-Total-Hours (F20)", () => {
  it("is the hours of every matching line, not only the page, and the JSON is unchanged", async () => {
    await db.insert(shifts).values({ agencyId: "agency-b", role: "RN", date: "2026-10-10", startTime: "19:00", endTime: "07:00", status: "filled", claimedBy: "nurse-1" });
    const page = await get(timesheetList, "/api/timesheets?limit=1", "admin-1");
    expect(page.headers.get("X-Total-Count")).toBe("2");
    expect(page.headers.get("X-Total-Hours")).toBe("24");
    expect(Object.keys(page.body as object)).toEqual(["timesheets"]);
    expect((await get(timesheetList, "/api/timesheets?q=zzzz", "admin-1")).headers.get("X-Total-Hours")).toBe("0");
    expect((await get(timesheetList, "/api/timesheets", "agency-b")).headers.get("X-Total-Hours")).toBe("12");
  });
});
