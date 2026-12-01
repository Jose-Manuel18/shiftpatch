import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/client/api";
import { canOpen, kindOfPerson, linkFor, recordHref } from "@/lib/client/links";
import { initialListData, listReducer, type ListData } from "@/lib/client/list-data";
import {
  NOT_FOUND,
  auditHref,
  credentialCover,
  credentialFile,
  credentialReview,
  fetchCredential,
  parseCredential,
  canDeleteShift, fetchPerson, fetchShift, holderOf, isNotFound, parseShift, shiftAction, shiftSubtitle } from "@/lib/client/records";
import type { Credential, Shift } from "@/lib/client/types";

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

  it("a credential opens for a nurse (the server shows only their own) and the admin, never an agency", () => {
    expect(canOpen("credential", "nurse")).toBe(true);
    expect(canOpen("credential", "admin")).toBe(true);
    expect(canOpen("credential", "agency")).toBe(false);
    expect(linkFor("credential", "cred-1", "nurse")).toBe("/credentials/cred-1");
    expect(linkFor("credential", "cred-1", "agency")).toBeUndefined();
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

  it("offers Delete on an open shift to its own agency and the admin only (F18)", () => {
    expect(canDeleteShift(shift(), agencyA)).toBe(true);
    expect(canDeleteShift(shift(), admin)).toBe(true);
    expect(canDeleteShift(shift(), agencyB)).toBe(false);
    expect(canDeleteShift(shift(), nurse)).toBe(false);
    // A filled shift is cancelled first, so the nurse who holds it is told.
    for (const viewer of [agencyA, admin]) expect(canDeleteShift(shift({ status: "filled", claimedBy: "nurse-1" }), viewer)).toBe(false);
  });
});

const credential = (over: Partial<Credential> = {}): Credential => ({
  id: "cred-1",
  nurseId: "nurse-1",
  nurseName: "Maria Lopez",
  expiresOn: "2027-01-01",
  status: "approved",
  fileName: null,
  hasFile: false,
  createdAt: "2026-11-27T21:54:00.000Z",
  reviewedBy: null,
  reviewedAt: null,
  ...over,
});

describe("loading one credential alone", () => {
  it("asks for that id and returns the credential", async () => {
    const asked: string[] = [];
    const found = await fetchCredential("cred-1", async (path) => {
      asked.push(path);
      return { data: credential() };
    });
    expect(asked).toEqual(["/api/credentials/cred-1"]);
    expect(found.id).toBe("cred-1");
  });

  it("reads a nurse's 403 (not theirs, or no such id) as not found, like an unknown id", async () => {
    const forbidden = async () => {
      throw new ApiError(403, "Forbidden");
    };
    await expect(fetchCredential("cred-2", forbidden)).rejects.toMatchObject({ status: 404, message: "Credential not found" });
    const missing = async () => {
      throw new ApiError(404, "Credential not found");
    };
    await expect(fetchCredential("cred-99", missing)).rejects.toMatchObject({ status: 404, message: "Credential not found" });
  });

  it("does not trust an answer that is not a credential", async () => {
    await expect(fetchCredential("cred-1", async () => ({ data: { id: "cred-1" } }))).rejects.toThrow("could not be read");
    expect(parseCredential({ ...credential(), status: "gone" })).toBeUndefined();
    expect(parseCredential(null)).toBeUndefined();
  });
});

describe("the lines on a credential's page", () => {
  const today = "2026-11-28";

  it("says what an approved credential covers, and when it has expired", () => {
    expect(credentialCover(credential(), today)).toEqual({ tone: "ok", text: "Approved. It covers shifts dated through 2027-01-01." });
    expect(credentialCover(credential({ expiresOn: "2026-06-01" }), today)).toEqual({
      tone: "bad",
      text: "Expired on 2026-06-01. It covers only shifts dated through that day.",
    });
    expect(credentialCover(credential({ expiresOn: today }), today).tone).toBe("ok");
  });

  it("says a pending or rejected credential lets no claim through", () => {
    expect(credentialCover(credential({ status: "pending" }), today)).toEqual({ tone: "warn", text: "Waiting for an admin. It allows no claims until it is approved." });
    expect(credentialCover(credential({ status: "rejected" }), today)).toEqual({ tone: "bad", text: "Rejected. It allows no claims." });
  });

  it("names the file, or says why a seed credential has none", () => {
    expect(credentialFile(credential({ hasFile: true, fileName: "license.pdf" }))).toEqual({ kind: "file", name: "license.pdf" });
    expect(credentialFile(credential({ hasFile: true, fileName: null }))).toEqual({ kind: "file", name: "Open file" });
    expect(credentialFile(credential())).toEqual({ kind: "seed", text: "No file. This credential comes from the seed data, which gives only its expiry date." });
  });

  it("says who reviewed it and when, that it is waiting, or that it came approved with the seed data", () => {
    expect(credentialReview(credential({ status: "pending" }))).toEqual({ kind: "waiting" });
    expect(credentialReview(credential())).toEqual({ kind: "seed" });
    expect(credentialReview(credential({ status: "rejected", reviewedBy: "admin-1", reviewedAt: "2026-11-28T10:00:00.000Z" }))).toEqual({
      kind: "reviewed",
      decision: "Rejected",
      by: "admin-1",
      at: "2026-11-28T10:00:00.000Z",
    });
  });
});
