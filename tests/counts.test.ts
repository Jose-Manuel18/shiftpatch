import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { GET as agencyCounts, POST as postAgencyCounts } from "@/app/api/agencies/[agencyId]/shifts/counts/route";
import { POST as cancel } from "@/app/api/shifts/[id]/cancel/route";
import { POST as claim } from "@/app/api/shifts/[id]/claim/route";
import { GET as allCounts, POST as postAllCounts } from "@/app/api/shifts/counts/route";
import { db } from "@/db/client";
import { auditLog } from "@/db/schema";
import { callJson, type SeedUser } from "./api";

const getAll = (as?: SeedUser) => callJson(allCounts, "GET", "/api/shifts/counts", { as });
const getAgency = (agencyId: string, as?: SeedUser) =>
  callJson(agencyCounts, "GET", `/api/agencies/${agencyId}/shifts/counts`, { as, params: { agencyId } });
const cancelShift2 = () =>
  callJson(cancel, "POST", "/api/shifts/shift-2/cancel", { as: "agency-a", params: { id: "shift-2" }, body: { reason: "no-show" } });

describe("GET /api/shifts/counts", () => {
  it.each(["admin-1", "nurse-1"] as const)("gives %s the seed counts: 2 open, 1 filled", async (as) => {
    expect(await getAll(as)).toMatchObject({ status: 200, body: { counts: { open: 2, filled: 1, cancelled: 0 }, total: 3 } });
  });

  it("counts only an agency's own shifts for an agency (rule 38)", async () => {
    expect(await getAll("agency-a")).toMatchObject({ status: 200, body: { counts: { open: 1, filled: 1, cancelled: 0 }, total: 2 } });
    expect((await getAll("agency-b")).body).toEqual({ counts: { open: 1, filled: 0, cancelled: 0 }, total: 1 });
  });

  it("counts a shift reopened by a cancel as open and cancelled, so open + filled is still the total", async () => {
    await cancelShift2();
    expect((await getAll("admin-1")).body).toEqual({ counts: { open: 3, filled: 0, cancelled: 1 }, total: 3 });
  });

  it("stops counting it as cancelled once a nurse claims it again", async () => {
    await cancelShift2();
    await callJson(claim, "POST", "/api/shifts/shift-2/claim", { as: "nurse-1", params: { id: "shift-2" } });
    expect((await getAll("admin-1")).body).toEqual({ counts: { open: 2, filled: 1, cancelled: 0 }, total: 3 });
  });

  it("answers 401 with no token and 405 to other methods", async () => {
    expect(await getAll()).toMatchObject({ status: 401, body: { error: "Not signed in" } });
    const response = postAllCounts();
    expect({ status: response.status, body: await response.json() }).toEqual({ status: 405, body: { error: "Method not allowed" } });
  });
});

describe("GET /api/agencies/:agencyId/shifts/counts", () => {
  it("gives each agency its own counts", async () => {
    expect(await getAgency("agency-a", "agency-a")).toMatchObject({
      status: 200,
      body: { agencyId: "agency-a", counts: { open: 1, filled: 1, cancelled: 0 }, total: 2 },
    });
    expect((await getAgency("agency-b", "agency-b")).body).toEqual({
      agencyId: "agency-b",
      counts: { open: 1, filled: 0, cancelled: 0 },
      total: 1,
    });
  });

  it("lets the admin read any agency, and counts a cancel only for its agency", async () => {
    await cancelShift2();
    expect((await getAgency("agency-a", "admin-1")).body).toMatchObject({ counts: { open: 2, filled: 0, cancelled: 1 } });
    expect((await getAgency("agency-b", "admin-1")).body).toMatchObject({ counts: { open: 1, filled: 0, cancelled: 0 } });
  });

  it("refuses another agency and a nurse with 403 and an audit row each", async () => {
    expect(await getAgency("agency-b", "agency-a")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect(await getAgency("agency-a", "nurse-1")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    const denied = await db.select().from(auditLog).where(eq(auditLog.outcome, "denied"));
    expect(denied.map((row) => row.actorId).sort()).toEqual(["agency-a", "nurse-1"]);
  });

  it("answers 401 with no token, 404 for an unknown agency, and 405 to other methods", async () => {
    expect(await getAgency("agency-a")).toMatchObject({ status: 401, body: { error: "Not signed in" } });
    expect(await getAgency("agency-z", "admin-1")).toMatchObject({ status: 404, body: { error: "Agency not found" } });
    expect(await getAgency("nurse-1", "admin-1")).toMatchObject({ status: 404, body: { error: "Agency not found" } });
    const response = postAgencyCounts();
    expect(response.status).toBe(405);
  });
});
