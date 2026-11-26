// Contract tests written from docs/ShiftPatch-Technical-Spec.md. The expected values are copied from it.
import { describe, expect, it, vi } from "vitest";
import { GET as agencyShifts } from "@/app/api/agencies/[agencyId]/shifts/route";
import { GET as loginWithWrongMethod, POST as login } from "@/app/api/auth/login/route";
import { POST as cancel } from "@/app/api/shifts/[id]/cancel/route";
import { POST as claim } from "@/app/api/shifts/[id]/claim/route";
import { GET as listShifts, POST as postShift } from "@/app/api/shifts/route";
import { db } from "@/db/client";
import { auditLog } from "@/db/schema";
import { callJson, type SeedUser } from "./api";

const SUNRISE = { agencyId: "agency-a", agencyName: "Sunrise Health Staffing" };
const METRO = { agencyId: "agency-b", agencyName: "Metro Care Partners" };
const SHIFT_1 = { id: "shift-1", ...SUNRISE, role: "RN", date: "2026-10-02", startTime: "19:00", endTime: "07:00", status: "open", claimedBy: null };
const SHIFT_2 = { id: "shift-2", ...SUNRISE, role: "LPN", date: "2026-10-03", startTime: "07:00", endTime: "19:00", status: "filled", claimedBy: "nurse-1" };
const SHIFT_3 = { id: "shift-3", ...METRO, role: "RN", date: "2026-10-04", startTime: "19:00", endTime: "07:00", status: "open", claimedBy: null };

const PASSWORD = "Trial2026!";
const claimShift = (id: string, as: "nurse-1" | "nurse-2") =>
  callJson(claim, "POST", `/api/shifts/${id}/claim`, { as, params: { id } });
const cancelShift = (id: string, as: SeedUser, body: unknown) =>
  callJson(cancel, "POST", `/api/shifts/${id}/cancel`, { as, params: { id }, body });
const postNewShift = (as: "agency-a" | "agency-b" | "nurse-1", body: unknown) =>
  callJson(postShift, "POST", "/api/shifts", { as, body });

describe("1. POST /api/auth/login", () => {
  it.each([
    ["maria.lopez@example.com", { id: "nurse-1", name: "Maria Lopez", role: "nurse" }],
    ["admin@sunrisehealth.example", { id: "agency-a", name: "Sunrise Health Staffing", role: "agency" }],
    ["alex.kim@example.com", { id: "admin-1", name: "Alex Kim", role: "admin" }],
  ])("logs in %s with the same shape for every role", async (email, user) => {
    const { status, body } = await callJson(login, "POST", "/api/auth/login", { body: { email, password: PASSWORD } });
    expect(status).toBe(200);
    expect(body).toEqual({ token: expect.stringMatching(/^[\w-]+\.[\w-]+\.[\w-]+$/), user });
  });

  it("returns a token the other routes accept", async () => {
    const { body } = await callJson(login, "POST", "/api/auth/login", {
      body: { email: "maria.lopez@example.com", password: PASSWORD },
    });
    const request = new Request("http://test/api/shifts", {
      headers: { authorization: `Bearer ${(body as { token: string }).token}` },
    });
    expect((await listShifts(request)).status).toBe(200);
  });

  it.each([
    ["a wrong password", { email: "maria.lopez@example.com", password: "nope" }],
    ["an unknown email", { email: "nobody@example.com", password: PASSWORD }],
    ["an empty password", { email: "maria.lopez@example.com", password: "" }],
  ])("answers 401 with the spec's message for %s", async (_case, credentials) => {
    expect(await callJson(login, "POST", "/api/auth/login", { body: credentials })).toMatchObject({
      status: 401,
      body: { error: "Invalid email or password" },
    });
  });
});

describe("2. GET /api/shifts", () => {
  it("lists every shift across both agencies in the spec's shape", async () => {
    const { status, body } = await callJson(listShifts, "GET", "/api/shifts", { as: "nurse-1" });
    expect(status).toBe(200);
    expect(body).toEqual({ shifts: [SHIFT_1, SHIFT_2, SHIFT_3] });
  });

  it("needs a token (rule 26)", async () => {
    expect(await callJson(listShifts, "GET", "/api/shifts")).toMatchObject({ status: 401, body: { error: "Not signed in" } });
  });

  it("filters and pages only when asked, with the total in a header (rule 35)", async () => {
    const { body, headers } = await callJson(listShifts, "GET", "/api/shifts?status=open&limit=1", { as: "nurse-1" });
    expect(body).toEqual({ shifts: [SHIFT_1] });
    expect(headers.get("X-Total-Count")).toBe("2");
  });
});

describe("3. POST /api/shifts", () => {
  it("posts an open shift scoped to the agency in the token", async () => {
    const { status, body } = await postNewShift("agency-a", {
      role: "RN",
      date: "2026-10-05",
      startTime: "07:00",
      endTime: "19:00",
      agencyId: "agency-b", // must be ignored: the agency comes from the token
    });
    expect(status).toBe(201);
    expect(body).toEqual({ id: "shift-4", ...SUNRISE, role: "RN", date: "2026-10-05", startTime: "07:00", endTime: "19:00", status: "open", claimedBy: null });
  });

  it("accepts a night shift on a past date (rules 19 and 20)", async () => {
    const { status } = await postNewShift("agency-b", { role: "RN", date: "2026-10-05", startTime: "19:00", endTime: "07:00" });
    expect(status).toBe(201);
  });

  it("refuses a nurse with 403 (only agencies post)", async () => {
    expect(await postNewShift("nurse-1", { role: "RN", date: "2026-10-05", startTime: "07:00", endTime: "19:00" })).toMatchObject({
      status: 403,
      body: { error: "Forbidden" },
    });
  });

  it.each([
    ["a bad date", { role: "RN", date: "2026-13-40", startTime: "07:00", endTime: "19:00" }],
    ["a bad time", { role: "RN", date: "2026-10-05", startTime: "25:00", endTime: "19:00" }],
    ["a missing field", { role: "RN", date: "2026-10-05" }],
  ])("answers 400 in the error shape for %s", async (_case, body) => {
    const result = await postNewShift("agency-a", body);
    expect(result.status).toBe(400);
    expect(result.body).toEqual({ error: expect.any(String) });
  });
});

describe("4. POST /api/shifts/:id/claim", () => {
  it("lets Maria claim shift-1, which touches her shift-2 (rule 22) and mixes RN with LPN (rule 21)", async () => {
    expect(await claimShift("shift-1", "nurse-1")).toMatchObject({
      status: 200,
      body: { ...SHIFT_1, status: "filled", claimedBy: "nurse-1" },
    });
  });

  it("blocks James, whose credential expired, with the spec's 403", async () => {
    expect(await claimShift("shift-3", "nurse-2")).toMatchObject({
      status: 403,
      body: { error: "Credential expired, cannot claim shift" },
    });
    const { body } = await callJson(listShifts, "GET", "/api/shifts", { as: "nurse-2" });
    expect(body).toEqual({ shifts: [SHIFT_1, SHIFT_2, SHIFT_3] });
  });

  it("answers 409 for a shift that is already filled (rule 28)", async () => {
    expect(await claimShift("shift-2", "nurse-1")).toMatchObject({ status: 409, body: { error: "Shift is no longer open" } });
  });

  it("lets only one of two simultaneous claims win (rule 28)", async () => {
    const results = await Promise.all([claimShift("shift-3", "nurse-1"), claimShift("shift-3", "nurse-1")]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
  });

  it("answers 409 for a shift that overlaps one the nurse holds (rule 23)", async () => {
    const posted = await postNewShift("agency-b", { role: "RN", date: "2026-10-03", startTime: "18:00", endTime: "20:00" });
    expect(await claimShift((posted.body as { id: string }).id, "nurse-1")).toMatchObject({
      status: 409,
      body: { error: "Shift overlaps with a shift you already hold" },
    });
  });

  it("answers 404 for an unknown shift and 403 for a role that cannot claim", async () => {
    expect(await claimShift("shift-999", "nurse-1")).toMatchObject({ status: 404, body: { error: "Shift not found" } });
    expect(await callJson(claim, "POST", "/api/shifts/shift-1/claim", { as: "agency-a", params: { id: "shift-1" } })).toMatchObject({ status: 403 });
  });
});

describe("5. POST /api/shifts/:id/cancel", () => {
  const reopened = { ...SHIFT_2, status: "open", claimedBy: null };

  it("reopens shift-2 on a no-show, exactly as in the spec", async () => {
    const { status, body } = await cancelShift("shift-2", "agency-a", { reason: "no-show" });
    expect(status).toBe(200);
    expect(body).toEqual({ ...reopened, cancellation: { reason: "no-show", previousNurseId: "nurse-1" } });
  });

  it.each(["nurse-1", "admin-1"] as const)("also lets %s cancel it, with either reason (rule 29)", async (as) => {
    expect(await cancelShift("shift-2", as, { reason: "advance" })).toMatchObject({
      status: 200,
      body: { ...reopened, cancellation: { reason: "advance", previousNurseId: "nurse-1" } },
    });
  });

  it.each(["nurse-2", "agency-b"] as const)("refuses %s, who neither holds nor owns the shift", async (as) => {
    expect(await cancelShift("shift-2", as, { reason: "advance" })).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect(await callJson(listShifts, "GET", "/api/shifts", { as })).toMatchObject({ body: { shifts: [SHIFT_1, SHIFT_2, SHIFT_3] } });
  });

  it("answers 400 for an unknown reason and 409 for a shift nobody holds", async () => {
    expect(await cancelShift("shift-2", "agency-a", { reason: "bored" })).toMatchObject({ status: 400 });
    expect(await cancelShift("shift-1", "agency-a", { reason: "advance" })).toMatchObject({ status: 409, body: { error: "Shift is not claimed" } });
  });
});

describe("6. GET /api/agencies/:agencyId/shifts", () => {
  const forAgency = (agencyId: string, as: "agency-a" | "agency-b" | "admin-1" | "nurse-1") =>
    callJson(agencyShifts, "GET", `/api/agencies/${agencyId}/shifts`, { as, params: { agencyId } });

  it("returns shift-1 and shift-2 to agency-a, and shift-3 only to agency-b", async () => {
    expect(await forAgency("agency-a", "agency-a")).toMatchObject({ status: 200, body: { agencyId: "agency-a", shifts: [SHIFT_1, SHIFT_2] } });
    expect((await forAgency("agency-b", "agency-b")).body).toEqual({ agencyId: "agency-b", shifts: [SHIFT_3] });
  });

  it("answers 403 when agency A asks for agency B's shifts, and records it (rules 27 and 33)", async () => {
    expect(await forAgency("agency-b", "agency-a")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect(await db.select().from(auditLog)).toMatchObject([
      { actorId: "agency-a", action: "GET /api/agencies/agency-b/shifts", outcome: "denied" },
    ]);
  });

  it("lets the admin see any agency, refuses nurses, and answers 404 for an unknown agency", async () => {
    expect((await forAgency("agency-b", "admin-1")).status).toBe(200);
    expect((await forAgency("agency-a", "nurse-1")).status).toBe(403);
    expect(await forAgency("agency-z", "admin-1")).toMatchObject({ status: 404, body: { error: "Agency not found" } });
  });
});

describe("Edge cases found by the independent review", () => {
  const dayShift = (date: string, role = "RN") => ({ role, date, startTime: "07:00", endTime: "19:00" });
  const idOf = (result: { body: unknown }) => (result.body as { id: string }).id;

  it("still lets Maria claim an October shift once the calendar is past her expiry date", async () => {
    vi.setSystemTime(new Date("2027-02-01T12:00:00Z"));
    expect((await claimShift("shift-1", "nurse-1")).status).toBe(200);
  });

  it("judges the credential on the day of the shift: the expiry day is allowed, the day after is not", async () => {
    const onExpiryDay = await postNewShift("agency-b", dayShift("2027-01-01"));
    const dayAfter = await postNewShift("agency-b", dayShift("2027-01-02"));
    expect((await claimShift(idOf(onExpiryDay), "nurse-1")).status).toBe(200);
    expect(await claimShift(idOf(dayAfter), "nurse-1")).toMatchObject({
      status: 403,
      body: { error: "Credential expired, cannot claim shift" },
    });
  });

  it("answers 400, not 500, for values the database cannot store", async () => {
    expect(await claimShift("\u0000", "nurse-1")).toEqual(expect.objectContaining({ status: 400, body: { error: "Invalid input" } }));
    expect((await postNewShift("agency-a", dayShift("0000-01-01"))).status).toBe(400);
  });

  it("treats a missing login field as a wrong one", async () => {
    expect(await callJson(login, "POST", "/api/auth/login", { body: { email: "maria.lopez@example.com" } })).toMatchObject({
      status: 401,
      body: { error: "Invalid email or password" },
    });
  });

  it("answers a wrong HTTP method in the error shape", async () => {
    const response = loginWithWrongMethod();
    expect([response.status, await response.json()]).toEqual([405, { error: "Method not allowed" }]);
  });

  it("lists shifts in creation order whatever their date, accepts any short role, and applies offset alone", async () => {
    await postNewShift("agency-a", dayShift("2026-09-01", "NP")); // dated before every seed shift
    const { body } = await callJson(listShifts, "GET", "/api/shifts?offset=2", { as: "nurse-1" });
    expect((body as { shifts: { id: string }[] }).shifts.map((shift) => shift.id)).toEqual(["shift-3", "shift-4"]);
  });

  it("writes one audit row per change, and never stores what was typed into a failed login", async () => {
    await claimShift("shift-1", "nurse-1");
    await postNewShift("agency-a", dayShift("2026-10-05"));
    await callJson(login, "POST", "/api/auth/login", { body: { email: "oops-my-password", password: "x" } });
    const rows = await db
      .select({ actorId: auditLog.actorId, action: auditLog.action, outcome: auditLog.outcome, target: auditLog.target, detail: auditLog.detail })
      .from(auditLog)
      .orderBy(auditLog.id);
    expect(rows).toEqual([
      { actorId: "nurse-1", action: "shift.claim", outcome: "ok", target: "shift-1", detail: null },
      { actorId: "agency-a", action: "shift.post", outcome: "ok", target: "shift-4", detail: null },
      { actorId: null, action: "auth.login", outcome: "denied", target: null, detail: null },
    ]);
  });
});
