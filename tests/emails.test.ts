import { asc, eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { GET as listEmails, POST as postEmails } from "@/app/api/emails/route";
import { POST as review } from "@/app/api/credentials/[id]/review/route";
import { POST as upload } from "@/app/api/credentials/route";
import { POST as cancelShift } from "@/app/api/shifts/[id]/cancel/route";
import { POST as claimShift } from "@/app/api/shifts/[id]/claim/route";
import { db } from "@/db/client";
import { auditLog, emailLog, shifts, users } from "@/db/schema";
import { seed } from "@/db/seed";
import { isReservedAddress } from "@/lib/email/address";
import { chooseTransport, deliver, logOnly, type EmailTransport } from "@/lib/email/transport";
import { callJson, type SeedUser } from "./api";

const claim = (id: string, as: SeedUser = "nurse-1") => callJson(claimShift, "POST", `/api/shifts/${id}/claim`, { as, params: { id } });
const cancel = (id: string, as: SeedUser, reason: "no-show" | "advance") =>
  callJson(cancelShift, "POST", `/api/shifts/${id}/cancel`, { as, params: { id }, body: { reason } });
const emails = (query = "", as?: SeedUser) => callJson(listEmails, "GET", `/api/emails${query}`, { as });
const rows = () => db.select().from(emailLog).orderBy(asc(emailLog.id));
const deniedFor = (action: string) => db.select().from(auditLog).where(sql`${auditLog.action} = ${action} and ${auditLog.outcome} = 'denied'`);

const upload_ = async (fileName = "license.pdf") => {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(Buffer.from("%PDF-1.4 secret contents"))], fileName));
  form.set("expiresOn", "2027-06-30");
  const { body } = await callJson(upload, "POST", "/api/credentials", { as: "nurse-1", form });
  return (body as { id: string }).id;
};
const decide = (id: string, decision: "approved" | "rejected") =>
  callJson(review, "POST", `/api/credentials/${id}/review`, { as: "admin-1", params: { id }, body: { decision } });

describe("reserved addresses", () => {
  it.each([
    "maria@example.com",
    "maria@example.net",
    "maria@example.org",
    "maria@Mail.Example.COM",
    "admin@sunrisehealth.example",
    "someone@x.y.test",
    "someone@host.invalid",
    "someone@printer.localhost",
    "someone@example.com.",
  ])("%s can never receive mail", (address) => expect(isReservedAddress(address)).toBe(true));

  it.each(["maria@clinic.org", "maria@example.company", "maria@notexample.com", "maria@example.com.au", "maria@myexample.com", "maria@test.com", "no-at-sign", ""])(
    "%s is not reserved",
    (address) => expect(isReservedAddress(address)).toBe(false),
  );
});

describe("sending interface", () => {
  const message = { to: "maria@clinic.org", toName: "Maria", subject: "s", body: "b" };

  it("with no service configured, the log-only transport holds every message", async () => {
    expect(chooseTransport({})).toBe(logOnly);
    expect(chooseTransport({ EMAIL_API_KEY: "key" })).toBe(logOnly);
    expect(await deliver(message, logOnly)).toEqual({ status: "held", reason: "no-sending-service" });
  });

  it("a reserved address is held as reserved-address, even when a service is connected", async () => {
    const send = vi.fn(async () => ({ status: "sent" as const }));
    const service: EmailTransport = { send };
    expect(await deliver({ ...message, to: "maria@example.com" }, service)).toEqual({ status: "held", reason: "reserved-address" });
    expect(send).not.toHaveBeenCalled();
    expect(await deliver(message, service)).toEqual({ status: "sent" });
    expect(send).toHaveBeenCalledOnce();
  });

  it("a service that throws is logged as failed, with no error text", async () => {
    const service: EmailTransport = { send: async () => Promise.reject(new Error("key sk_live_123 refused")) };
    expect(await deliver(message, service)).toEqual({ status: "failed", reason: "transport-error" });
  });
});

describe("claim", () => {
  it("writes one held email to the nurse and one to the agency, in the same change", async () => {
    const { status } = await claim("shift-1");
    expect(status).toBe(200);

    const [toNurse, toAgency, ...rest] = await rows();
    expect(rest).toEqual([]);
    expect(toNurse).toMatchObject({
      recipientId: "nurse-1",
      recipientAddress: "maria.lopez@example.com",
      kind: "shift-claimed",
      shiftId: "shift-1",
      credentialId: null,
      status: "held",
      reason: "reserved-address",
      subject: "You're booked: RN shift with Sunrise Health Staffing on 2026-10-02",
    });
    expect(toNurse.body).toContain("Hello Maria Lopez,");
    expect(toNurse.body).toContain("Agency: Sunrise Health Staffing");
    expect(toNurse.body).toContain("Role: RN");
    expect(toNurse.body).toContain("Date: 2026-10-02");
    // The shift's times are printed as stored, 24-hour, and a night shift says it ends the next day (rule 20).
    expect(toNurse.body).toContain("Time: 19:00 to 07:00 (ends the next day)");
    expect(toAgency).toMatchObject({
      recipientId: "agency-a",
      recipientAddress: "admin@sunrisehealth.example",
      kind: "shift-claimed",
      shiftId: "shift-1",
      status: "held",
      reason: "reserved-address",
      subject: "Maria Lopez claimed your RN shift on 2026-10-02",
    });
    expect(toAgency.body).toContain("Maria Lopez claimed your shift.");
  });

  it("a day shift does not say it ends the next day, and 08:00 to 08:00 does (rule 20)", async () => {
    await db.update(shifts).set({ startTime: "07:00", endTime: "19:00" }).where(eq(shifts.id, "shift-1"));
    await claim("shift-1");
    await db.update(shifts).set({ startTime: "08:00", endTime: "08:00" }).where(eq(shifts.id, "shift-3"));
    await claim("shift-3");
    const bodies = (await rows()).map((row) => row.body);
    expect(bodies[0]).toContain("Time: 07:00 to 19:00\n");
    expect(bodies[0]).not.toContain("next day");
    expect(bodies[2]).toContain("Time: 08:00 to 08:00 (ends the next day)");
  });

  it("is held as no-sending-service for an address that could receive mail", async () => {
    await db.update(users).set({ email: "maria@clinic.org" }).where(eq(users.id, "nurse-1"));
    await claim("shift-1");
    const [toNurse, toAgency] = await rows();
    expect(toNurse).toMatchObject({ recipientAddress: "maria@clinic.org", status: "held", reason: "no-sending-service" });
    expect(toAgency).toMatchObject({ status: "held", reason: "reserved-address" });
  });

  it("writes nothing when the claim is refused (403, 409 not open, 409 overlap, 404)", async () => {
    expect((await claim("shift-1", "nurse-2")).status).toBe(403); // expired credential
    expect((await claim("shift-2")).status).toBe(409); // already filled
    expect((await claim("shift-99")).status).toBe(404);
    // nurse-1 holds shift-2 (07:00 to 19:00 on 10-03); a shift on the same day that overlaps it is refused by the database.
    await db.update(shifts).set({ date: "2026-10-03", startTime: "10:00", endTime: "14:00" }).where(eq(shifts.id, "shift-3"));
    expect((await claim("shift-3")).status).toBe(409);
    expect(await rows()).toEqual([]);
  });

  it("never changes the answer or the change when writing the email fails", async () => {
    await db.execute(sql`alter table email_log add constraint boom check (false)`);
    let answered;
    try {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      answered = await claim("shift-1");
    } finally {
      vi.restoreAllMocks();
      await db.execute(sql`alter table email_log drop constraint boom`);
    }
    expect(answered.status).toBe(200);
    expect(answered.body).toEqual({
      id: "shift-1",
      agencyId: "agency-a",
      agencyName: "Sunrise Health Staffing",
      role: "RN",
      date: "2026-10-02",
      startTime: "19:00",
      endTime: "07:00",
      status: "filled",
      claimedBy: "nurse-1",
    });
    const [held] = await db.select({ status: shifts.status, claimedBy: shifts.claimedBy }).from(shifts).where(eq(shifts.id, "shift-1"));
    expect(held).toEqual({ status: "filled", claimedBy: "nurse-1" });
    expect(await rows()).toEqual([]);
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "shift.claim"))).toHaveLength(1);
  });
});

describe("cancel", () => {
  // shift-2 (agency-a, LPN, 2026-10-03 07:00 to 19:00) is held by nurse-1 in the seed.
  it("by the admin: tells the nurse who lost the shift and the agency, with the reason", async () => {
    expect((await cancel("shift-2", "admin-1", "no-show")).status).toBe(200);
    const [toNurse, toAgency, ...rest] = await rows();
    expect(rest).toEqual([]);
    expect(toNurse).toMatchObject({
      recipientId: "nurse-1",
      kind: "shift-cancelled",
      shiftId: "shift-2",
      status: "held",
      reason: "reserved-address",
      subject: "Cancelled: your LPN shift with Sunrise Health Staffing on 2026-10-03",
    });
    expect(toNurse.body).toContain("Reason: no-show");
    expect(toNurse.body).toContain("Time: 07:00 to 19:00\n");
    expect(toAgency).toMatchObject({
      recipientId: "agency-a",
      kind: "shift-cancelled",
      subject: "Cancelled: Maria Lopez's LPN shift on 2026-10-03 is open again",
    });
    expect(toAgency.body).toContain("Reason: no-show");
  });

  it("by the nurse: only the agency hears of it (the nurse sees the banner)", async () => {
    await cancel("shift-2", "nurse-1", "advance");
    const written = await rows();
    expect(written.map((row) => row.recipientId)).toEqual(["agency-a"]);
    expect(written[0].body).toContain("Reason: advance");
  });

  it("by the agency: only the nurse hears of it", async () => {
    await cancel("shift-2", "agency-a", "advance");
    expect((await rows()).map((row) => row.recipientId)).toEqual(["nurse-1"]);
  });

  it("writes nothing when the cancel is refused", async () => {
    expect((await cancel("shift-2", "nurse-2", "advance")).status).toBe(403);
    expect((await cancel("shift-2", "agency-b", "advance")).status).toBe(403);
    expect((await cancel("shift-1", "admin-1", "advance")).status).toBe(409); // open
    expect((await cancel("shift-2", "admin-1", "bogus" as "advance")).status).toBe(400);
    expect(await rows()).toEqual([]);
  });
});

describe("credential review", () => {
  it("tells the nurse an approval, without the file name or the file", async () => {
    const id = await upload_("secret-ssn-scan.pdf");
    expect((await decide(id, "approved")).status).toBe(200);
    const [email, ...rest] = await rows();
    expect(rest).toEqual([]);
    expect(email).toMatchObject({
      recipientId: "nurse-1",
      kind: "credential-reviewed",
      credentialId: id,
      shiftId: null,
      status: "held",
      reason: "reserved-address",
      subject: "Your credential was approved",
    });
    expect(email.body).toContain("Hello Maria Lopez,");
    expect(email.body).toContain("valid through 2027-06-30");
    expect(`${email.subject}\n${email.body}`).not.toMatch(/secret|ssn|\.pdf|contents/i);
  });

  it("tells the nurse a rejection", async () => {
    const id = await upload_();
    await decide(id, "rejected");
    const [email] = await rows();
    expect(email.subject).toBe("Your credential was rejected");
    expect(email.body).toContain("Upload a new document");
  });

  it("writes nothing for a second review (409) or an unknown credential (404)", async () => {
    const id = await upload_();
    await decide(id, "approved");
    expect((await decide(id, "rejected")).status).toBe(409);
    expect((await decide("cred-99", "approved")).status).toBe(404);
    expect(await rows()).toHaveLength(1);
  });
});

type Email = {
  id: number;
  createdAt: string;
  recipientId: string;
  recipientName: string;
  recipientAddress: string;
  kind: string;
  subject: string;
  body: string;
  shiftId: string | null;
  credentialId: string | null;
  status: string;
  reason: string | null;
};
const list = async (query = "") => {
  const { status, headers, body } = await emails(query, "admin-1");
  return { status, total: Number(headers.get("x-total-count")), emails: (body as { emails: Email[] }).emails, body };
};

describe("GET /api/emails", () => {
  /** Five emails: a claim (2), an admin cancel (2), one credential review (1). */
  const fill = async () => {
    await claim("shift-1");
    await cancel("shift-2", "admin-1", "no-show");
    await decide(await upload_(), "approved");
  };

  it("answers 401 with no token, and writes no audit row for it", async () => {
    expect(await emails()).toMatchObject({ status: 401, body: { error: "Not signed in" } });
    expect(await deniedFor("GET /api/emails")).toEqual([]);
  });

  it.each(["nurse-1", "agency-a"] as const)("answers 403 to %s and logs the denied attempt", async (as) => {
    expect(await emails("", as)).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect(await deniedFor("GET /api/emails")).toHaveLength(1);
  });

  it("answers 405 to other methods", async () => {
    const response = postEmails();
    expect({ status: response.status, body: await response.json() }).toEqual({ status: 405, body: { error: "Method not allowed" } });
  });

  it("lists newest first with the recipient's name and the total in X-Total-Count", async () => {
    await fill();
    const { status, total, emails: found } = await list();
    expect(status).toBe(200);
    expect(total).toBe(5);
    expect(found.map((email) => email.id)).toEqual([...found.map((email) => email.id)].sort((a, b) => b - a));
    expect(found[0]).toMatchObject({
      recipientId: "nurse-1",
      recipientName: "Maria Lopez",
      recipientAddress: "maria.lopez@example.com",
      kind: "credential-reviewed",
      status: "held",
      reason: "reserved-address",
    });
    expect(found[0].body).toContain("Hello Maria Lopez");
  });

  it("is paged, never unbounded", async () => {
    await fill();
    expect((await list("?limit=2")).emails).toHaveLength(2);
    const second = await list("?limit=2&offset=2");
    expect(second.emails).toHaveLength(2);
    expect(second.total).toBe(5);
    expect((await list("?limit=2&offset=4")).emails).toHaveLength(1);
    expect((await list("?limit=2&offset=40")).emails).toEqual([]);
  });

  it("filters by kind and by status", async () => {
    await fill();
    expect((await list("?kind=shift-claimed")).total).toBe(2);
    expect((await list("?kind=shift-cancelled")).total).toBe(2);
    expect((await list("?kind=credential-reviewed")).total).toBe(1);
    expect((await list("?status=held")).total).toBe(5);
    expect((await list("?status=sent")).total).toBe(0);
    expect((await list("?status=held&kind=shift-claimed")).total).toBe(2);
    expect((await list("?kind=")).total).toBe(5);
  });

  it("searches the subject, the recipient's name and the address, and finds nothing for text that is not there", async () => {
    await fill();
    expect((await list("?q=booked")).emails.map((email) => email.subject)).toEqual(["You're booked: RN shift with Sunrise Health Staffing on 2026-10-02"]);
    expect((await list("?q=maria.lopez@")).total).toBe(3); // the address of the nurse's three emails
    expect((await list("?q=SUNRISE")).total).toBe(4); // the agency's two emails by name, and the nurse's two by subject
    expect((await list("?q=Metro")).total).toBe(0);
    expect((await list("?q=100%25")).total).toBe(0); // "%" is text, not a wildcard
    expect((await list("?q=")).total).toBe(5);
    expect((await list("?q=approved&kind=credential-reviewed&status=held")).total).toBe(1);
  });

  it("sorts, and breaks ties the same way on every page", async () => {
    await fill();
    const subjects = (await list("?sort=subject")).emails.map((email) => email.subject);
    expect(subjects).toEqual([...subjects].sort((a, b) => a.localeCompare(b)));
    const names = (await list("?sort=-recipientName")).emails.map((email) => email.recipientName);
    expect(names).toEqual([...names].sort().reverse());
    const oldest = (await list("?sort=createdAt")).emails.map((email) => email.id);
    expect(oldest).toEqual([...oldest].sort((a, b) => a - b));
    const paged = [...(await list("?sort=kind&limit=2")).emails, ...(await list("?sort=kind&limit=2&offset=2")).emails, ...(await list("?sort=kind&limit=2&offset=4")).emails];
    expect(new Set(paged.map((email) => email.id)).size).toBe(5);
  });

  it.each([
    ["?limit=0", "limit"],
    ["?limit=101", "limit"],
    ["?offset=-1", "offset"],
    ["?kind=bogus", "kind"],
    ["?status=bogus", "status"],
    ["?sort=body", "sort"],
    [`?q=${"x".repeat(101)}`, "q"],
  ])("answers 400 to %s and logs it for the signed-in admin", async (query, field) => {
    const { status, body } = await emails(query, "admin-1");
    expect(status).toBe(400);
    expect((body as { error: string }).error).toContain(field);
    expect(await deniedFor("GET /api/emails")).toHaveLength(1);
  });

  it("is emptied by the seed", async () => {
    await fill();
    await seed(db as never);
    expect((await list()).total).toBe(0);
  });
});
