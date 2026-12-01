import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { GET as agencyCounts } from "@/app/api/agencies/[agencyId]/shifts/counts/route";
import { GET as listAgencyShifts } from "@/app/api/agencies/[agencyId]/shifts/route";
import { POST as cancelShift } from "@/app/api/shifts/[id]/cancel/route";
import { POST as claimShift } from "@/app/api/shifts/[id]/claim/route";
import { DELETE as deleteShift, GET as getShift } from "@/app/api/shifts/[id]/route";
import { GET as allCounts } from "@/app/api/shifts/counts/route";
import { GET as listShifts } from "@/app/api/shifts/route";
import { db } from "@/db/client";
import { auditLog, cancellations, shifts } from "@/db/schema";
import { call, callJson, type SeedUser } from "./api";

// F18: DELETE /api/shifts/:id. Outside the spec (AGENTS.md rule 36). Seed: shift-1 (agency-a, open), shift-2 (agency-a, filled by
// nurse-1), shift-3 (agency-b, open).

const remove = (id: string, as?: SeedUser, headers?: Record<string, string>) =>
  call(deleteShift, "DELETE", `/api/shifts/${id}`, { as, params: { id }, headers });
const removeJson = (id: string, as?: SeedUser) => callJson(deleteShift, "DELETE", `/api/shifts/${id}`, { as, params: { id } });
const ids = (body: unknown) => (body as { shifts: { id: string }[] }).shifts.map((shift) => shift.id);
const auditFor = (action: string) => db.select().from(auditLog).where(eq(auditLog.action, action));

describe("DELETE /api/shifts/:id", () => {
  it("lets the owning agency delete an open shift: 204, no body, one audit row", async () => {
    const response = await remove("shift-1", "agency-a");
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");

    const rows = await auditFor("shift.delete");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorId: "agency-a", outcome: "ok", target: "shift-1" });
  });

  it("keeps the row, marked deleted, so the history still points at it", async () => {
    await remove("shift-1", "agency-a");
    const [row] = await db.select().from(shifts).where(eq(shifts.id, "shift-1"));
    expect(row.deletedAt).toBeInstanceOf(Date);
    expect(row).toMatchObject({ status: "open", claimedBy: null });
  });

  it("lets the admin delete any agency's open shift", async () => {
    expect((await remove("shift-3", "admin-1")).status).toBe(204);
  });

  it("refuses a filled shift with 409 and an audit row: it is cancelled first, so the nurse is told", async () => {
    for (const as of ["agency-a", "admin-1"] as const) {
      const { status, body } = await removeJson("shift-2", as);
      expect(status).toBe(409);
      expect(body).toEqual({ error: "Shift is filled. Cancel it before deleting it" });
    }
    const denied = await db.select().from(auditLog).where(and(eq(auditLog.action, "DELETE /api/shifts/shift-2"), eq(auditLog.outcome, "denied")));
    expect(denied).toHaveLength(2);
    const [row] = await db.select().from(shifts).where(eq(shifts.id, "shift-2"));
    expect(row).toMatchObject({ status: "filled", claimedBy: "nurse-1", deletedAt: null });
  });

  it("deletes a shift once it is cancelled", async () => {
    await callJson(cancelShift, "POST", "/api/shifts/shift-2/cancel", { as: "agency-a", params: { id: "shift-2" }, body: { reason: "advance" } });
    expect((await remove("shift-2", "agency-a")).status).toBe(204);
    // The cancellation stays in the history.
    expect(await db.select().from(cancellations).where(eq(cancellations.shiftId, "shift-2"))).toHaveLength(1);
  });

  it("checks in rule 25's order: 401, 403 for a nurse, 404, 403 for another agency", async () => {
    expect((await removeJson("shift-1")).status).toBe(401);
    expect(await removeJson("shift-1", "nurse-1")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect(await removeJson("shift-99", "agency-a")).toMatchObject({ status: 404, body: { error: "Shift not found" } });
    expect(await removeJson("shift-3", "agency-a")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    const [row] = await db.select().from(shifts).where(eq(shifts.id, "shift-3"));
    expect(row.deletedAt).toBeNull();
  });

  it("answers 404 for a shift already deleted", async () => {
    await remove("shift-1", "agency-a");
    expect(await removeJson("shift-1", "agency-a")).toMatchObject({ status: 404, body: { error: "Shift not found" } });
  });

  it("refuses a cookie request from another origin (the same guard as every change)", async () => {
    const response = await call(deleteShift, "DELETE", "/api/shifts/shift-1", {
      cookie: "agency-a",
      params: { id: "shift-1" },
      headers: { origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
  });
});

describe("a deleted shift is gone everywhere", () => {
  it("leaves every list, count and lookup, and can no longer be claimed or cancelled", async () => {
    await remove("shift-1", "agency-a");

    expect(ids((await callJson(listShifts, "GET", "/api/shifts", { as: "nurse-1" })).body)).toEqual(["shift-2", "shift-3"]);
    const agency = await callJson(listAgencyShifts, "GET", "/api/agencies/agency-a/shifts", { as: "agency-a", params: { agencyId: "agency-a" } });
    expect(ids(agency.body)).toEqual(["shift-2"]);
    expect(agency.headers.get("X-Total-Count")).toBe("1");

    expect((await callJson(allCounts, "GET", "/api/shifts/counts", { as: "admin-1" })).body).toMatchObject({ counts: { open: 1, filled: 1 }, total: 2 });
    const counts = await callJson(agencyCounts, "GET", "/api/agencies/agency-a/shifts/counts", { as: "agency-a", params: { agencyId: "agency-a" } });
    expect(counts.body).toMatchObject({ counts: { open: 0, filled: 1 }, total: 1 });

    expect((await callJson(getShift, "GET", "/api/shifts/shift-1", { as: "admin-1", params: { id: "shift-1" } })).status).toBe(404);
    expect(await callJson(claimShift, "POST", "/api/shifts/shift-1/claim", { as: "nurse-1", params: { id: "shift-1" } })).toMatchObject({
      status: 404,
      body: { error: "Shift not found" },
    });
    expect((await callJson(cancelShift, "POST", "/api/shifts/shift-1/cancel", { as: "admin-1", params: { id: "shift-1" }, body: { reason: "advance" } })).status).toBe(404);
  });

  it("is never claimed by a claim that read it before the delete: the database holds it open", async () => {
    await db.update(shifts).set({ deletedAt: new Date() }).where(eq(shifts.id, "shift-1"));
    await expect(db.update(shifts).set({ status: "filled", claimedBy: "nurse-1" }).where(eq(shifts.id, "shift-1"))).rejects.toThrow();
  });

  it("never touches the spec's answers while nothing is deleted", async () => {
    expect(ids((await callJson(listShifts, "GET", "/api/shifts", { as: "nurse-1" })).body)).toEqual(["shift-1", "shift-2", "shift-3"]);
  });
});
