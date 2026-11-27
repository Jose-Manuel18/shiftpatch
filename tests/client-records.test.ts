import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/client/api";
import { canOpen, kindOfPerson, linkFor, recordHref } from "@/lib/client/links";
import { initialListData, listReducer, type ListData } from "@/lib/client/list-data";
import { NOT_FOUND, auditHref, fetchPerson, fetchShift, holderOf, isNotFound, parseShift, shiftAction, shiftSubtitle } from "@/lib/client/records";
import type { Shift } from "@/lib/client/types";

const shift = (over: Partial<Shift> = {}): Shift => ({
  id: "shift-2",
  agencyId: "agency-a",
  agencyName: "Sunrise Health Staffing",
  role: "LPN",
  date: "2026-10-03",
  startTime: "07:00",
  endTime: "19:00",
  status: "open",
  claimedBy: null,
  ...over,
});

describe("where an id leads, and who may follow it", () => {
  it("every role may open a shift; only the admin opens a nurse or an agency", () => {
    for (const role of ["nurse", "agency", "admin"] as const) expect(canOpen("shift", role)).toBe(true);
    expect(canOpen("nurse", "admin")).toBe(true);
    expect(canOpen("agency", "admin")).toBe(true);
    for (const role of ["nurse", "agency"] as const) {
      expect(canOpen("nurse", role)).toBe(false);
      expect(canOpen("agency", role)).toBe(false);
    }
    expect(canOpen("shift", undefined)).toBe(false);
  });

  it("gives the address where the viewer may open it, and nothing (plain text) where not", () => {
    expect(linkFor("shift", "shift-2", "nurse")).toBe("/shifts/shift-2");
    expect(linkFor("nurse", "nurse-1", "admin")).toBe("/nurses/nurse-1");
    expect(linkFor("agency", "agency-a", "admin")).toBe("/agencies/agency-a");
    expect(linkFor("nurse", "nurse-1", "agency")).toBeUndefined();
    expect(linkFor("agency", "agency-a", "nurse")).toBeUndefined();
  });

  it("encodes an odd id so it can never change the address", () => {
    expect(recordHref("shift", "a/b?c")).toBe("/shifts/a%2Fb%3Fc");
  });

  it("the admin has no page of their own", () => {
    expect(kindOfPerson("nurse")).toBe("nurse");
    expect(kindOfPerson("agency")).toBe("agency");
    expect(kindOfPerson("admin")).toBeUndefined();
  });
});

describe("loading one shift alone", () => {
  it("asks for that id and returns the spec's shape", async () => {
    const asked: string[] = [];
    const found = await fetchShift("shift-2", async (path) => {
      asked.push(path);
      return { data: shift() };
    });
    expect(asked).toEqual(["/api/shifts/shift-2"]);
    expect(found.id).toBe("shift-2");
  });

  it("lets the server's 404 through, in its own words", async () => {
    const get = async () => {
      throw new ApiError(404, "Shift not found");
    };
    await expect(fetchShift("shift-99", get)).rejects.toMatchObject({ status: 404, message: "Shift not found" });
  });

  it("does not trust an answer that is not a shift", async () => {
    await expect(fetchShift("shift-2", async () => ({ data: { id: "shift-2" } }))).rejects.toThrow("could not be read");
    expect(parseShift({ ...shift(), status: "gone" })).toBeUndefined();
    expect(parseShift(null)).toBeUndefined();
  });
});

describe("loading one nurse or agency from the directory", () => {
  const nurse = { id: "nurse-1", name: "Maria Lopez", role: "nurse" };
  const agency = { id: "agency-a", name: "Sunrise Health Staffing", role: "agency" };

  it("asks the directory for that one id", async () => {
    const asked: unknown[] = [];
    const found = await fetchPerson("nurse-1", "nurse", async (path, query) => {
      asked.push([path, query]);
      return { data: { people: [nurse] } };
    });
    expect(asked).toEqual([["/api/directory", { ids: "nurse-1" }]]);
    expect(found).toEqual(nurse);
  });

  it("an id the directory leaves out (unknown, or hidden) is not found", async () => {
    await expect(fetchPerson("nurse-9", "nurse", async () => ({ data: { people: [] } }))).rejects.toMatchObject({ status: 404, message: NOT_FOUND.nurse });
  });

  it("a person of the other role is not found: /nurses/agency-a is not a page", async () => {
    await expect(fetchPerson("agency-a", "nurse", async () => ({ data: { people: [agency] } }))).rejects.toMatchObject({ status: 404 });
    await expect(fetchPerson("agency-a", "agency", async () => ({ data: { people: [agency] } }))).resolves.toEqual(agency);
  });

  it("tells 'not found' from a failure", () => {
    expect(isNotFound(404)).toBe(true);
    expect(isNotFound(500)).toBe(false);
    expect(isNotFound(0)).toBe(false);
    expect(isNotFound(undefined)).toBe(false);
  });

  it("a list remembers the status of its failure, so a page can say 'not found' or 'did not load'", () => {
    let state: ListData<string> = initialListData<string>();
    state = listReducer(state, { type: "failure", message: "Shift not found", status: 404 });
    expect(state).toMatchObject({ phase: "failed", error: "Shift not found", errorStatus: 404 });
    state = listReducer(state, { type: "success", rows: ["x"], total: 1, at: 1 });
    expect(state.errorStatus).toBeUndefined();
  });
});

describe("the lines on a shift's page", () => {
  const latest = { reason: "no-show" as const, previousNurseId: "nurse-1" };

  it("names the role and the agency, and why an open shift opened again", () => {
    expect(shiftSubtitle(shift(), undefined)).toBe("LPN at Sunrise Health Staffing.");
    expect(shiftSubtitle(shift(), latest)).toBe("LPN at Sunrise Health Staffing. Open again after a no-show.");
    expect(shiftSubtitle(shift(), { reason: "advance", previousNurseId: "nurse-1" })).toBe("LPN at Sunrise Health Staffing. Open again after a cancel with advance notice.");
    // A filled shift is not "open again", whatever its history.
    expect(shiftSubtitle(shift({ status: "filled" }), latest)).toBe("LPN at Sunrise Health Staffing.");
  });

  it("says who holds it, or who held it last", () => {
    expect(holderOf(shift({ status: "filled", claimedBy: "nurse-2" }), latest)).toEqual({ kind: "held", id: "nurse-2" });
    expect(holderOf(shift(), latest)).toEqual({ kind: "last", id: "nurse-1" });
    expect(holderOf(shift(), undefined)).toEqual({ kind: "nobody" });
  });

  it("links the admin to the audit log searched for this shift", () => {
    expect(auditHref("shift-2")).toBe("/admin?audit.q=shift-2#audit-log");
  });
});

describe("the action in the pinned bar", () => {
  const nurse = { id: "nurse-1", role: "nurse" as const };
  const agencyA = { id: "agency-a", role: "agency" as const };
  const agencyB = { id: "agency-b", role: "agency" as const };
  const admin = { id: "admin-1", role: "admin" as const };

  it("a nurse claims an open shift", () => {
    expect(shiftAction(shift(), nurse)).toEqual({ kind: "claim" });
  });

  it("the nurse who holds it gets the cancel pair preset to advance; another nurse gets a sentence", () => {
    expect(shiftAction(shift({ status: "filled", claimedBy: "nurse-1" }), nurse)).toEqual({ kind: "cancel", preset: "advance" });
    expect(shiftAction(shift({ status: "filled", claimedBy: "nurse-2" }), nurse)).toMatchObject({ kind: "none", text: "Another nurse holds this shift." });
  });

  it("its own agency and the admin cancel a filled shift, with the reason following the shift's start", () => {
    const filled = shift({ status: "filled", claimedBy: "nurse-1" });
    expect(shiftAction(filled, agencyA)).toEqual({ kind: "cancel", preset: undefined });
    expect(shiftAction(filled, admin)).toEqual({ kind: "cancel", preset: undefined });
  });

  it("another agency may look and not act", () => {
    expect(shiftAction(shift({ status: "filled", claimedBy: "nurse-1" }), agencyB)).toMatchObject({ kind: "none", text: "This shift belongs to another agency." });
    expect(shiftAction(shift(), agencyB)).toMatchObject({ kind: "none" });
  });

  it("an open shift has nobody to cancel for an agency or the admin: a plain sentence", () => {
    for (const viewer of [agencyA, admin]) {
      const action = shiftAction(shift(), viewer);
      expect(action).toMatchObject({ kind: "none" });
      expect("text" in action && action.text.startsWith("Nobody holds this shift.")).toBe(true);
    }
  });
});
