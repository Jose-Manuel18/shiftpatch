import { count, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  DELETE as credentialDelete,
  GET as getCredential,
  PATCH as credentialPatch,
  POST as credentialPost,
  PUT as credentialPut,
} from "@/app/api/credentials/[id]/route";
import { GET as listCredentials } from "@/app/api/credentials/route";
import { GET as directory, DELETE as directoryDelete, PATCH as directoryPatch, POST as directoryPost, PUT as directoryPut } from "@/app/api/directory/route";
import {
  GET as getShift,
  PATCH as shiftPatch,
  POST as shiftPost,
  PUT as shiftPut,
} from "@/app/api/shifts/[id]/route";
import { GET as listShifts } from "@/app/api/shifts/route";
import { db } from "@/db/client";
import { auditLog, cancellations, credentials, shifts, users } from "@/db/schema";
import { callJson, type SeedUser } from "./api";

// B14: the two one-record routes. Both are outside the spec (AGENTS.md rule 36).

const ALL: SeedUser[] = ["nurse-1", "nurse-2", "agency-a", "agency-b", "admin-1"];

const auditRows = async () => (await db.select({ n: count() }).from(auditLog))[0].n;

describe("GET /api/shifts/:id", () => {
  const get = (id: string, as?: SeedUser) => callJson(getShift, "GET", `/api/shifts/${id}`, { as, params: { id } });

  it("answers the spec's shift shape, exactly, for every role", async () => {
    for (const as of ALL) {
      const { status, body } = await get("shift-2", as);
      expect(status).toBe(200);
      expect(body).toEqual({
        id: "shift-2",
        agencyId: "agency-a",
        agencyName: "Sunrise Health Staffing",
        role: "LPN",
        date: "2026-10-03",
        startTime: "07:00",
        endTime: "19:00",
        status: "filled",
        claimedBy: "nurse-1",
      });
    }
  });

  it("shows an open shift with claimedBy null, and another agency's shift (rule 38: every role sees every shift)", async () => {
    expect((await get("shift-3", "agency-a")).body).toEqual({
      id: "shift-3",
      agencyId: "agency-b",
      agencyName: "Metro Care Partners",
      role: "RN",
      date: "2026-10-04",
      startTime: "19:00",
      endTime: "07:00",
      status: "open",
      claimedBy: null,
    });
    expect((await get("shift-3", "nurse-2")).status).toBe(200);
  });

  it("is the same object the list returns for that shift", async () => {
    const { body } = await callJson(listShifts, "GET", "/api/shifts", { as: "admin-1" });
    for (const shift of (body as { shifts: { id: string }[] }).shifts) {
      expect((await get(shift.id, "nurse-1")).body).toEqual(shift);
    }
  });

  it("answers 404 { error: 'Shift not found' } for an unknown id", async () => {
    for (const id of ["shift-999", "nope", "SHIFT-1", "shift-1%20", "shift-1' or '1'='1"]) {
      expect(await get(id, "nurse-1")).toMatchObject({ status: 404, body: { error: "Shift not found" } });
    }
  });

  it("answers 401 with no token, and that comes before the 404", async () => {
    expect(await get("shift-1")).toMatchObject({ status: 401, body: { error: "Not signed in" } });
    expect(await get("shift-999")).toMatchObject({ status: 401, body: { error: "Not signed in" } });
  });

  it("is never cached", async () => {
    const { headers } = await get("shift-1", "agency-a");
    expect(headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("answers 405 in the error shape for other methods", async () => {
    for (const handler of [shiftPost, shiftPut, shiftPatch]) {
      const response = handler();
      expect(response.status).toBe(405);
      expect(await response.json()).toEqual({ error: "Method not allowed" });
    }
  });

  it("changes nothing and is not audited when it succeeds; a 404 for a signed-in user is (rule 33)", async () => {
    const before = await auditRows();
    await get("shift-1", "nurse-1");
    expect(await auditRows()).toBe(before);
    await get("shift-999", "nurse-1");
    expect(await auditRows()).toBe(before + 1);
    await get("shift-999");
    expect(await auditRows()).toBe(before + 1);
  });
});

describe("GET /api/credentials/:id", () => {
  const get = (id: string, as?: SeedUser) => callJson(getCredential, "GET", `/api/credentials/${id}`, { as, params: { id } });
  const deniedRows = () => db.select().from(auditLog).where(eq(auditLog.outcome, "denied"));

  const addUpload = () =>
    db.insert(credentials).values({
      id: "cred-3",
      nurseId: "nurse-1",
      expiresOn: "2028-03-31",
      fileName: "license.pdf",
      fileType: "application/pdf",
      fileData: Buffer.from("%PDF-1.4 test"),
    });

  it("answers a seed credential to its nurse: no file, approved, never reviewed by anyone", async () => {
    const { status, body } = await get("cred-1", "nurse-1");
    expect(status).toBe(200);
    expect(body).toMatchObject({
      id: "cred-1",
      nurseId: "nurse-1",
      nurseName: "Maria Lopez",
      expiresOn: "2027-01-01",
      status: "approved",
      fileName: null,
      hasFile: false,
      reviewedBy: null,
      reviewedAt: null,
    });
    expect(typeof (body as { createdAt: unknown }).createdAt).toBe("string");
  });

  it("is the same object the list returns for that credential, and never carries the file bytes", async () => {
    await addUpload();
    const { body: list } = await callJson(listCredentials, "GET", "/api/credentials", { as: "admin-1" });
    for (const row of (list as { credentials: { id: string }[] }).credentials) {
      const { body } = await get(row.id, "admin-1");
      expect(body).toEqual(row);
      expect(Object.keys(body as object)).not.toContain("fileData");
    }
  });

  it("lets the admin read any credential, and answers 404 { error: 'Credential not found' } for an unknown id", async () => {
    expect((await get("cred-2", "admin-1")).status).toBe(200);
    expect(await get("cred-99", "admin-1")).toMatchObject({ status: 404, body: { error: "Credential not found" } });
  });

  it("answers a nurse 403 for a credential that is not theirs, whether it exists or not (rule 54), with an audit row", async () => {
    expect(await get("cred-2", "nurse-1")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect(await get("cred-99", "nurse-1")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect(await deniedRows()).toHaveLength(2);
  });

  it("refuses an agency with 403: a credential is the nurse's private document", async () => {
    expect(await get("cred-1", "agency-a")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect(await deniedRows()).toHaveLength(1);
  });

  it("answers 401 with no token, before anything else, and logs nothing", async () => {
    const before = await auditRows();
    expect(await get("cred-99")).toMatchObject({ status: 401, body: { error: "Not signed in" } });
    expect(await auditRows()).toBe(before);
  });

  it("is never cached, and a successful read is not audited", async () => {
    const before = await auditRows();
    const { headers } = await get("cred-1", "nurse-1");
    expect(headers.get("Cache-Control")).toBe("private, no-store");
    expect(await auditRows()).toBe(before);
  });

  it("answers 405 in the error shape for other methods", async () => {
    for (const handler of [credentialPost, credentialPut, credentialPatch, credentialDelete]) {
      const response = handler();
      expect(response.status).toBe(405);
      expect(await response.json()).toEqual({ error: "Method not allowed" });
    }
  });
});

type Person = { id: string; name: string; role: "nurse" | "agency" | "admin" };

describe("GET /api/directory", () => {
  const get = (query: string, as?: SeedUser) => callJson(directory, "GET", `/api/directory${query}`, { as });
  const people = (body: unknown) => (body as { people: Person[] }).people;
  const idsOf = async (query: string, as: SeedUser) => people((await get(query, as)).body).map((person) => person.id);
  const EVERYONE = "?ids=nurse-1,nurse-2,agency-a,agency-b,admin-1";

  describe("input", () => {
    it("answers 401 with no token, before any validation", async () => {
      expect(await get("?ids=nurse-1")).toMatchObject({ status: 401, body: { error: "Not signed in" } });
      expect(await get("")).toMatchObject({ status: 401, body: { error: "Not signed in" } });
      expect(await get("?ids=a&q=b&limit=1000")).toMatchObject({ status: 401 });
    });

    it("answers 400 with a clear message when neither ids nor q is given", async () => {
      for (const query of ["", "?q=", "?q=%20%20", "?ids=", "?ids=,,", "?limit=5", "?role=nurse"]) {
        expect(await get(query, "admin-1")).toMatchObject({ status: 400, body: { error: "Give either ids or q" } });
      }
    });

    it("answers 400 when both ids and q are given", async () => {
      expect(await get("?ids=nurse-1&q=maria", "admin-1")).toMatchObject({ status: 400, body: { error: "Give either ids or q, not both" } });
    });

    it("takes at most 100 ids, counting each listed id", async () => {
      const ids = (n: number) => Array.from({ length: n }, (_, i) => `nurse-${i + 1}`).join(",");
      expect((await get(`?ids=${ids(100)}`, "admin-1")).status).toBe(200);
      expect(await get(`?ids=${ids(101)}`, "admin-1")).toMatchObject({ status: 400, body: { error: "ids: must list at most 100 ids" } });
    });

    it("answers 400 for a q over 100 characters, a bad limit and a bad offset or role", async () => {
      expect((await get(`?q=${"a".repeat(101)}`, "admin-1")).status).toBe(400);
      expect((await get("?q=a&limit=0", "admin-1")).status).toBe(400);
      expect((await get("?q=a&limit=101", "admin-1")).status).toBe(400);
      expect((await get("?q=a&offset=-1", "admin-1")).status).toBe(400);
      expect((await get("?q=a&role=admin2", "admin-1")).status).toBe(400);
    });

    it("writes a row to the audit log for a 400 to a signed-in user (rule 33), and none for a 401", async () => {
      const before = await auditRows();
      await get("?q=a&limit=0", "nurse-1");
      expect(await auditRows()).toBe(before + 1);
      await get("?q=a&limit=0");
      expect(await auditRows()).toBe(before + 1);
    });

    it("is not audited when it succeeds, is never cached, and ignores a parameter it does not know", async () => {
      const before = await auditRows();
      const { status, headers } = await get("?ids=nurse-1&unknown=1", "nurse-1");
      expect(status).toBe(200);
      expect(headers.get("Cache-Control")).toBe("private, no-store");
      expect(await auditRows()).toBe(before);
    });

    it("answers 405 in the error shape for other methods", async () => {
      for (const handler of [directoryPost, directoryPut, directoryPatch, directoryDelete]) {
        const response = handler();
        expect(response.status).toBe(405);
        expect(await response.json()).toEqual({ error: "Method not allowed" });
      }
    });
  });

  describe("answer", () => {
    it("is { people: [{ id, name, role }] } and nothing else about a person", async () => {
      const { status, body } = await get("?ids=nurse-1,agency-a", "admin-1");
      expect(status).toBe(200);
      expect(body).toEqual({
        people: [
          { id: "nurse-1", name: "Maria Lopez", role: "nurse" },
          { id: "agency-a", name: "Sunrise Health Staffing", role: "agency" },
        ].sort((a, b) => a.name.localeCompare(b.name)),
      });
      expect(JSON.stringify(body)).not.toMatch(/email|password|hash/i);
    });

    it("lists by name, then id, and puts the total in X-Total-Count", async () => {
      const { headers, body } = await get(EVERYONE, "admin-1");
      expect(people(body).map((person) => person.name)).toEqual(["Alex Kim", "James Cook", "Maria Lopez", "Metro Care Partners", "Sunrise Health Staffing"]);
      expect(headers.get("X-Total-Count")).toBe("5");
    });

    it("leaves out an unknown id without an error, and ignores a repeated id", async () => {
      const { status, body, headers } = await get("?ids=nurse-1,nope,nurse-1,%20nurse-1%20", "admin-1");
      expect(status).toBe(200);
      expect(people(body).map((person) => person.id)).toEqual(["nurse-1"]);
      expect(headers.get("X-Total-Count")).toBe("1");
      expect((await get("?ids=nope", "admin-1")).body).toEqual({ people: [] });
    });

    it("searches the name, any case, any part of it", async () => {
      expect(await idsOf("?q=MARIA", "admin-1")).toEqual(["nurse-1"]);
      expect(await idsOf("?q=ook", "admin-1")).toEqual(["nurse-2"]);
      expect(await idsOf("?q=%20care%20", "admin-1")).toEqual(["agency-b"]);
      expect(await idsOf("?q=zzzz", "admin-1")).toEqual([]);
    });

    it("searches the id for anyone, and the email for the admin only (F20)", async () => {
      expect(await idsOf("?q=nurse-1", "admin-1")).toEqual(["nurse-1"]);
      expect(await idsOf("?q=AGENCY-B", "admin-1")).toEqual(["agency-b"]);
      expect(await idsOf("?q=james.cook@", "admin-1")).toEqual(["nurse-2"]);
      expect(await idsOf("?q=metrocare.example", "admin-1")).toEqual(["agency-b"]);
      // Anyone else finds a person by name or id, never by an address: it would tell them whose address it is.
      expect(await idsOf("?q=metrocare.example", "nurse-1")).toEqual([]);
      expect(await idsOf("?q=agency-b", "nurse-1")).toEqual(["agency-b"]);
      expect(await idsOf("?q=maria.lopez@", "nurse-1")).toEqual([]);
      expect(await idsOf("?q=nurse-1", "agency-a")).toEqual(["nurse-1"]);
      expect(await idsOf("?q=nurse-2", "agency-a")).toEqual([]);
    });

    it("browses everyone the caller may see with browse=1, paged by name, with the total in the body (F20)", async () => {
      const all = await get("?browse=1", "admin-1");
      expect(all.status).toBe(200);
      expect(all.body).toEqual({
        people: [
          { id: "admin-1", name: "Alex Kim", role: "admin" },
          { id: "nurse-2", name: "James Cook", role: "nurse" },
          { id: "nurse-1", name: "Maria Lopez", role: "nurse" },
          { id: "agency-b", name: "Metro Care Partners", role: "agency" },
          { id: "agency-a", name: "Sunrise Health Staffing", role: "agency" },
        ],
        total: 5,
      });
      expect(all.headers.get("X-Total-Count")).toBe("5");
      expect(await idsOf("?browse=1&role=nurse&limit=1&offset=1", "admin-1")).toEqual(["nurse-1"]);
      expect((await get("?browse=1&role=agency", "admin-1")).body).toMatchObject({ total: 2 });
      expect(await idsOf("?browse=1&q=maria", "admin-1")).toEqual(["nurse-1"]);
      expect((await get("?browse=1&includeCounts=1&role=nurse&q=a", "admin-1")).body).toMatchObject({ total: 2, counts: { all: 5, nurse: 2, agency: 2, admin: 1 } });
      expect(Object.keys((await get("?q=a&includeCounts=1", "admin-1")).body as object)).toEqual(["people"]);
      // Browsing is the admin's People list: anyone else gets 403, with a denied row (rules 25 and 33).
      const before = await auditRows();
      expect(await get("?browse=1", "nurse-2")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
      expect(await get("?browse=1&q=a", "agency-b")).toMatchObject({ status: 403, body: { error: "Forbidden" } });
      expect(await auditRows()).toBe(before + 2);
      expect(await get("?browse=1&ids=nurse-1", "admin-1")).toMatchObject({ status: 400, body: { error: "Give either ids or browse, not both" } });
      expect(await get("?browse=0", "admin-1")).toMatchObject({ status: 400, body: { error: "Give either ids or q" } });
    });

    it("takes % and _ in q as plain characters", async () => {
      expect(await idsOf("?q=%25", "admin-1")).toEqual([]);
      expect(await idsOf("?q=_", "admin-1")).toEqual([]);
      await db.insert(users).values({ id: "nurse-pct", email: "pct@example.com", name: "Fifty 50% Nurse", role: "nurse", passwordHash: "x" });
      expect(await idsOf("?q=50%25", "admin-1")).toEqual(["nurse-pct"]);
    });

    it("filters by role, in both modes", async () => {
      expect(await idsOf("?q=a&role=agency", "admin-1")).toEqual(["agency-b", "agency-a"]);
      expect(await idsOf("?q=a&role=nurse", "admin-1")).toEqual(["nurse-2", "nurse-1"]);
      expect(await idsOf(`${EVERYONE}&role=admin`, "admin-1")).toEqual(["admin-1"]);
    });

    it("pages with limit and offset, and the total stays the whole match", async () => {
      const first = await get("?q=a&limit=2", "admin-1");
      expect(people(first.body).map((p) => p.id)).toEqual(["admin-1", "nurse-2"]);
      expect(first.headers.get("X-Total-Count")).toBe("5");
      const second = await get("?q=a&limit=2&offset=2", "admin-1");
      expect(people(second.body).map((p) => p.id)).toEqual(["nurse-1", "agency-b"]);
      const last = await get("?q=a&limit=2&offset=4", "admin-1");
      expect(people(last.body).map((p) => p.id)).toEqual(["agency-a"]);
      expect((await get("?q=a&limit=2&offset=50", "admin-1")).body).toEqual({ people: [] });
    });

    it("pages a q search 50 at a time when no limit is given", async () => {
      await db.insert(users).values(Array.from({ length: 60 }, (_, i) => ({ id: `n-${i}`, email: `n${i}@example.com`, name: `Pat ${String(i).padStart(2, "0")}`, role: "nurse" as const, passwordHash: "x" })));
      const { body, headers } = await get("?q=pat", "admin-1");
      expect(people(body)).toHaveLength(50);
      expect(headers.get("X-Total-Count")).toBe("60");
    });
  });

  describe("who sees whom", () => {
    it("the admin sees everyone: nurses, agencies and admins", async () => {
      expect(await idsOf(EVERYONE, "admin-1")).toEqual(["admin-1", "nurse-2", "nurse-1", "agency-b", "agency-a"]);
      expect(await idsOf("?q=k", "admin-1")).toEqual(["admin-1", "nurse-2"]);
    });

    it("a nurse sees every agency and only themself", async () => {
      expect(await idsOf(EVERYONE, "nurse-1")).toEqual(["nurse-1", "agency-b", "agency-a"]);
      expect(await idsOf(EVERYONE, "nurse-2")).toEqual(["nurse-2", "agency-b", "agency-a"]);
      expect(await idsOf("?q=a", "nurse-2")).toEqual(["nurse-2", "agency-b", "agency-a"]);
      expect(await idsOf("?q=maria", "nurse-2")).toEqual([]);
      expect(await idsOf("?q=maria", "nurse-1")).toEqual(["nurse-1"]);
      expect(await idsOf("?q=alex", "nurse-1")).toEqual([]);
    });

    it("an agency sees every agency, plus the nurses who hold one of its shifts", async () => {
      // Seed: nurse-1 holds shift-2, which agency-a owns.
      expect(await idsOf(EVERYONE, "agency-a")).toEqual(["nurse-1", "agency-b", "agency-a"]);
      expect(await idsOf(EVERYONE, "agency-b")).toEqual(["agency-b", "agency-a"]);
      expect(await idsOf("?q=maria", "agency-a")).toEqual(["nurse-1"]);
      expect(await idsOf("?q=maria", "agency-b")).toEqual([]);
      expect(await idsOf("?q=james", "agency-a")).toEqual([]);
    });

    it("an agency also sees a nurse who held one of its shifts and cancelled (previousNurseId)", async () => {
      expect(await idsOf("?ids=nurse-2", "agency-a")).toEqual([]);
      // nurse-2 cancelled a shift of agency-a. The shift is open again, so only the cancellation shows the link.
      await db.insert(cancellations).values({ shiftId: "shift-1", reason: "advance", previousNurseId: "nurse-2", agencyId: "agency-a", cancelledBy: "nurse-2" });
      expect(await idsOf("?ids=nurse-2", "agency-a")).toEqual(["nurse-2"]);
      expect(await idsOf("?q=james", "agency-a")).toEqual(["nurse-2"]);
      expect(await idsOf("?ids=nurse-2", "agency-b")).toEqual([]);
    });

    it("holding a shift of another agency shows a nurse to that agency only", async () => {
      await db.update(shifts).set({ status: "filled", claimedBy: "nurse-2" }).where(eq(shifts.id, "shift-3"));
      expect(await idsOf("?ids=nurse-2", "agency-b")).toEqual(["nurse-2"]);
      expect(await idsOf("?q=james", "agency-b")).toEqual(["nurse-2"]);
      expect(await idsOf("?ids=nurse-2", "agency-a")).toEqual([]);
      expect(await idsOf("?q=james", "agency-a")).toEqual([]);
    });

    it("a nurse stops showing to an agency once the shift is open again and there is no cancellation row", async () => {
      expect(await idsOf("?ids=nurse-1", "agency-a")).toEqual(["nurse-1"]);
      await db.update(shifts).set({ status: "open", claimedBy: null }).where(eq(shifts.id, "shift-2"));
      expect(await idsOf("?ids=nurse-1", "agency-a")).toEqual([]);
    });

    it("never says a person exists when they may not be seen: no 403, same answer as an unknown id", async () => {
      const hidden = await get("?ids=admin-1,nurse-2", "nurse-1");
      const unknown = await get("?ids=nope-1,nope-2", "nurse-1");
      expect(hidden.status).toBe(200);
      expect(hidden.body).toEqual(unknown.body);
      expect(hidden.headers.get("X-Total-Count")).toBe(unknown.headers.get("X-Total-Count"));
    });

    it("counts only the people the caller may see in X-Total-Count", async () => {
      expect((await get("?q=a", "nurse-2")).headers.get("X-Total-Count")).toBe("3");
      expect((await get("?q=a", "admin-1")).headers.get("X-Total-Count")).toBe("5");
    });
  });
});
