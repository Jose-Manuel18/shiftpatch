import { asc, eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as listEmails, POST as postEmails } from "@/app/api/emails/route";
import { POST as review } from "@/app/api/credentials/[id]/review/route";
import { POST as upload } from "@/app/api/credentials/route";
import { POST as cancelShift } from "@/app/api/shifts/[id]/cancel/route";
import { POST as claimShift } from "@/app/api/shifts/[id]/claim/route";
import { db } from "@/db/client";
import { auditLog, emailLog, shifts, users } from "@/db/schema";
import { seed } from "@/db/seed";
import { isReservedAddress } from "@/lib/email/address";
import { DAILY_SEND_CAP, DAILY_SEND_CAP_PER_PERSON, emailConfig, modeOf, planDelivery, sendPlanned } from "@/lib/email/delivery";
import { logOnly, mailjetTransport, type EmailTransport } from "@/lib/email/transport";
import { callJson, type SeedUser } from "./api";

// `after()` only runs inside a request. Here it keeps the callback, so a test can say "the answer is out" and then "now it sends".
const afterCallbacks: (() => unknown)[] = [];
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (callback: () => unknown) => void afterCallbacks.push(callback) }));
const flush = async () => {
  while (afterCallbacks.length > 0) await afterCallbacks.shift()?.();
};
afterEach(() => {
  afterCallbacks.length = 0;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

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
  const mailjetEnv = { MAILJET_API_KEY: "key-1", MAILJET_SECRET_KEY: "secret-1", EMAIL_FROM: "sender@clinic.org" };

  it("with no service configured, the log-only transport holds every message", () => {
    expect(emailConfig({}).transport).toBe(logOnly);
    expect(modeOf(emailConfig({}))).toBe("log-only");
    expect(planDelivery(message, emailConfig({}), 50)).toEqual({ status: "held", reason: "no-sending-service" });
    expect(planDelivery({ ...message, to: "maria@example.com" }, emailConfig({}), 50)).toEqual({ status: "held", reason: "reserved-address" });
  });

  it("Mailjet is chosen only when both keys and the sender are set", () => {
    for (const missing of Object.keys(mailjetEnv)) {
      const partial = { ...mailjetEnv, EMAIL_DEMO_INBOX: "owner@demo.org", [missing]: " " };
      expect(emailConfig(partial).transport).toBe(logOnly);
    }
    expect(emailConfig(mailjetEnv).transport.sends).toBe(true);
    expect(modeOf(emailConfig(mailjetEnv))).toBe("live");
    expect(modeOf(emailConfig({ ...mailjetEnv, EMAIL_DEMO_INBOX: "owner@demo.org" }))).toBe("demo-inbox");
  });

  it("a demo inbox that is not an address, or is a reserved one, turns sending off", () => {
    expect(emailConfig({ ...mailjetEnv, EMAIL_DEMO_INBOX: "not-an-address" }).transport).toBe(logOnly);
    expect(emailConfig({ ...mailjetEnv, EMAIL_DEMO_INBOX: "owner@example.com" }).transport).toBe(logOnly);
  });

  it("a reserved address is never sent to directly, even when a service is connected", () => {
    const live = emailConfig(mailjetEnv);
    expect(planDelivery({ ...message, to: "maria@example.com" }, live, 50)).toEqual({ status: "held", reason: "reserved-address" });
    expect(planDelivery({ ...message, to: "ops@clinic.example" }, live, 50)).toEqual({ status: "held", reason: "reserved-address" });
    expect(planDelivery(message, live, 50)).toEqual({ status: "sending", message, demo: false });
  });

  it("a demo inbox takes every message, reserved addresses too, with a [demo] subject and a line naming who it was for", () => {
    const demo = emailConfig({ ...mailjetEnv, EMAIL_DEMO_INBOX: "owner@demo.org" });
    for (const to of ["maria@clinic.org", "maria.lopez@example.com"]) {
      const plan = planDelivery({ ...message, to }, demo, 50);
      expect(plan).toMatchObject({ status: "sending", demo: true, message: { to: "owner@demo.org", subject: "[demo] s" } });
      expect(plan.status === "sending" && plan.message.body).toBe(`This demo email was meant for Maria <${to}>.\n\nb`);
    }
  });

  it("past one person's share of the day a message is held with person-daily-cap; the day's cap is named first (B17)", () => {
    const live = emailConfig(mailjetEnv);
    expect(DAILY_SEND_CAP_PER_PERSON).toBe(10);
    expect(planDelivery(message, live, 40, 0)).toEqual({ status: "held", reason: "person-daily-cap" });
    expect(planDelivery(message, live, 0, 0)).toEqual({ status: "held", reason: "daily-cap" });
    expect(planDelivery(message, live, 40, 1)).toEqual({ status: "sending", message, demo: false });
    expect(planDelivery({ ...message, to: "maria@example.com" }, live, 40, 0)).toEqual({ status: "held", reason: "reserved-address" });
    expect(planDelivery(message, emailConfig({}), 40, 0)).toEqual({ status: "held", reason: "no-sending-service" });
  });

  it("past the daily cap a message is held with daily-cap", () => {
    const live = emailConfig(mailjetEnv);
    expect(DAILY_SEND_CAP).toBe(50);
    expect(planDelivery(message, live, 0)).toEqual({ status: "held", reason: "daily-cap" });
    expect(planDelivery({ ...message, to: "maria@example.com" }, live, 0)).toEqual({ status: "held", reason: "reserved-address" });
  });

  it("a send that throws is failed with a fixed reason and no error text", async () => {
    const plan = planDelivery(message, emailConfig(mailjetEnv), 50);
    if (plan.status !== "sending") throw new Error("expected a send");
    const service: EmailTransport = { sends: true, send: async () => Promise.reject(new Error("key token-abc refused")) };
    expect(await sendPlanned(plan, service)).toEqual({ status: "failed", reason: "transport-error" });
  });
});

describe("the Mailjet transport", () => {
  const message = { to: "maria@clinic.org", toName: "Maria Lopez", subject: "Hello", body: "Text" };
  const build = (fetchMock: typeof fetch, timeoutMs?: number) => mailjetTransport({ apiKey: "key-1", secretKey: "secret-1", from: "sender@clinic.org", fetch: fetchMock, timeoutMs });
  const answer = (body: unknown, status = 200) => vi.fn(async () => Response.json(body, { status }));

  it("posts the message to Send API v3.1 with basic auth, and succeeds on Status success", async () => {
    const fetchMock = answer({ Messages: [{ Status: "success" }] });
    expect(await build(fetchMock as never).send(message)).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.mailjet.com/v3.1/send");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from("key-1:secret-1").toString("base64")}`);
    expect(JSON.parse(init.body as string)).toEqual({
      Messages: [{ From: { Email: "sender@clinic.org", Name: "ShiftPatch" }, To: [{ Email: "maria@clinic.org", Name: "Maria Lopez" }], Subject: "Hello", TextPart: "Text" }],
    });
  });

  it.each([401, 429, 500])("answers failed http-%i for an HTTP error", async (status) => {
    expect(await build(answer({ ErrorMessage: "secret details" }, status) as never).send(message)).toEqual({ ok: false, reason: `http-${status}` });
  });

  it("answers failed rejected for a 200 that is not success, keeping only a short error code", async () => {
    expect(await build(answer({ Messages: [{ Status: "error", Errors: [{ ErrorCode: "mj-0013", ErrorMessage: "Invalid sender, key-1" }] }] }) as never).send(message)).toEqual({ ok: false, reason: "rejected-mj-0013" });
    expect(await build(answer({ Messages: [{ Status: "error" }] }) as never).send(message)).toEqual({ ok: false, reason: "rejected" });
    expect(await build(answer({}) as never).send(message)).toEqual({ ok: false, reason: "rejected" });
    expect(await build(vi.fn(async () => new Response("not json")) as never).send(message)).toEqual({ ok: false, reason: "rejected" });
  });

  it("answers failed timeout when Mailjet does not answer in time, and network when it cannot be reached", async () => {
    const hangs = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason))));
    expect(await build(hangs as never, 20).send(message)).toEqual({ ok: false, reason: "timeout" });
    expect(await build(vi.fn(async () => Promise.reject(new TypeError("fetch failed"))) as never).send(message)).toEqual({ ok: false, reason: "network" });
  });
});

describe("sending, after the answer", () => {
  const MAILJET = { MAILJET_API_KEY: "key-1", MAILJET_SECRET_KEY: "secret-1", EMAIL_FROM: "sender@clinic.org" };
  const DEMO = "owner@demo-inbox.org";
  const mailjet = (extra: Record<string, string> = { EMAIL_DEMO_INBOX: DEMO }) => {
    for (const [name, value] of Object.entries({ ...MAILJET, ...extra })) vi.stubEnv(name, value);
  };
  const fetchWith = (respond: () => Promise<Response>) => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(respond);
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  const ok = () => Promise.resolve(Response.json({ Messages: [{ Status: "success" }] }));
  const sentTo = (fetchMock: ReturnType<typeof fetchWith>) =>
    fetchMock.mock.calls.map(([, init]) => (JSON.parse(init.body as string) as { Messages: { To: { Email: string }[]; Subject: string; TextPart: string }[] }).Messages[0]);
  const SHIFT_1 = { id: "shift-1", agencyId: "agency-a", agencyName: "Sunrise Health Staffing", role: "RN", date: "2026-10-02", startTime: "19:00", endTime: "07:00", status: "filled", claimedBy: "nurse-1" };

  it("answers first, then sends: the rows wait as held (sending) until the callback runs", async () => {
    mailjet();
    const fetchMock = fetchWith(ok);
    const answered = await claim("shift-1");
    expect(answered).toMatchObject({ status: 200, body: SHIFT_1 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await rows()).map((row) => [row.status, row.reason])).toEqual([["held", "sending"], ["held", "sending"]]);

    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((await rows()).map((row) => [row.status, row.reason])).toEqual([["sent", "demo-inbox"], ["sent", "demo-inbox"]]);
  });

  it("with a demo inbox, every email goes to that one address, even for the reserved sample users", async () => {
    mailjet();
    const fetchMock = fetchWith(ok);
    await claim("shift-1");
    await flush();
    const calls = sentTo(fetchMock);
    expect(calls.map((call) => call.To[0].Email)).toEqual([DEMO, DEMO]);
    expect(calls[0].Subject).toBe("[demo] You're booked: RN shift with Sunrise Health Staffing on 2026-10-02");
    expect(calls[0].TextPart.startsWith("This demo email was meant for Maria Lopez <maria.lopez@example.com>.\n\n")).toBe(true);
    expect(calls[1].TextPart.startsWith("This demo email was meant for Sunrise Health Staffing <admin@sunrisehealth.example>.\n\n")).toBe(true);
  });

  it("the log and the admin list keep the intended recipient and the original text, never the demo inbox", async () => {
    mailjet();
    fetchWith(ok);
    await claim("shift-1");
    await flush();
    const stored = await rows();
    expect(stored.map((row) => row.recipientAddress)).toEqual(["maria.lopez@example.com", "admin@sunrisehealth.example"]);
    expect(stored[0].subject).toBe("You're booked: RN shift with Sunrise Health Staffing on 2026-10-02");
    expect(stored[0].body.startsWith("Hello Maria Lopez,")).toBe(true);

    const { body } = await emails("", "admin-1");
    expect(JSON.stringify(body)).not.toContain(DEMO);
    expect(body).toMatchObject({ mode: "demo-inbox" });
    expect(JSON.stringify(body)).not.toMatch(/key-1|secret-1|sender@clinic\.org/);
  });

  it("with no demo inbox it sends only to real addresses: the reserved ones stay held", async () => {
    mailjet({});
    const fetchMock = fetchWith(ok);
    await db.update(users).set({ email: "maria@clinic.org" }).where(eq(users.id, "nurse-1"));
    await claim("shift-1");
    await flush();
    expect(sentTo(fetchMock).map((call) => call.To[0].Email)).toEqual(["maria@clinic.org"]);
    expect(sentTo(fetchMock)[0].Subject.startsWith("[demo]")).toBe(false);
    expect((await rows()).map((row) => [row.status, row.reason])).toEqual([["sent", null], ["held", "reserved-address"]]);
    expect((await emails("", "admin-1")).body).toMatchObject({ mode: "live" });
  });

  it("with no keys the mode is log-only and nothing is sent", async () => {
    const fetchMock = fetchWith(ok);
    await claim("shift-1");
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await emails("", "admin-1")).body).toMatchObject({ mode: "log-only" });
  });

  const sentToday = (count: number, status: "sent" | "failed" | "held" = "sent", when = sql`now()`, reason: string | null = null) =>
    db.insert(emailLog).values(
      Array.from({ length: count }, () => ({ recipientId: "nurse-2", recipientAddress: "james.cook@example.com", kind: "shift-claimed" as const, subject: "s", body: "b", shiftId: "shift-3", status, reason, createdAt: when })),
    );

  it("stops at 50 sent per UTC day, counted from the log: the next one is held with daily-cap", async () => {
    mailjet();
    const fetchMock = fetchWith(ok);
    await sentToday(DAILY_SEND_CAP - 1);
    await claim("shift-1");
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const last = (await rows()).slice(-2);
    expect(last.map((row) => [row.status, row.reason])).toEqual([["sent", "demo-inbox"], ["held", "daily-cap"]]);
  });

  it("counts failed tries and waiting rows too, and not held ones or yesterday's", async () => {
    mailjet();
    const fetchMock = fetchWith(ok);
    await sentToday(30, "failed");
    await sentToday(20, "held", sql`now()`, "sending");
    await sentToday(500, "held", sql`now()`, "reserved-address");
    await sentToday(500, "sent", sql`now() - interval '2 days'`);
    await claim("shift-1");
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await rows()).slice(-2).map((row) => [row.status, row.reason])).toEqual([["held", "daily-cap"], ["held", "daily-cap"]]);
  });

  // B17 (security review, finding 6): one account must not be able to use up the day's 50 sends for everybody.
  const causedToday = (count: number, causedBy: SeedUser, when = sql`now()`) =>
    db.insert(emailLog).values(
      Array.from({ length: count }, () => ({ recipientId: "nurse-2", recipientAddress: "james.cook@example.com", kind: "shift-claimed" as const, subject: "s", body: "b", shiftId: "shift-3", status: "sent" as const, causedBy, createdAt: when })),
    );

  it("writes on each row whose action caused it", async () => {
    await claim("shift-1");
    await cancel("shift-1", "agency-a", "advance");
    expect((await rows()).map((row) => [row.kind, row.recipientId, row.causedBy])).toEqual([
      ["shift-claimed", "nurse-1", "nurse-1"],
      ["shift-claimed", "agency-a", "nurse-1"],
      ["shift-cancelled", "nurse-1", "agency-a"],
    ]);
  });

  it("a nurse who claims and cancels the same shift over and over sends 10 emails, not the day's 50", async () => {
    mailjet();
    const fetchMock = fetchWith(ok);
    for (let i = 0; i < 17; i++) {
      expect((await claim("shift-1")).status).toBe(200);
      expect((await cancel("shift-1", "nurse-1", "advance")).status).toBe(200);
    }
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(DAILY_SEND_CAP_PER_PERSON);
    const outcomes = (await rows()).map((row) => `${row.status}:${row.reason}`);
    expect(outcomes).toHaveLength(51); // 17 rounds of 3: two for the claim, one for the cancel
    expect(outcomes.filter((outcome) => outcome === "held:sending" || outcome === "sent:demo-inbox")).toHaveLength(10);
    expect(outcomes.slice(10).every((outcome) => outcome === "held:person-daily-cap")).toBe(true);

    // Everybody else still gets their email: the agency cancels a shift that nurse holds, and the admin reviews a credential.
    const credentialId = await upload_();
    await cancel("shift-2", "agency-a", "no-show");
    await decide(credentialId, "approved");
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(DAILY_SEND_CAP_PER_PERSON + 2);
    expect((await rows()).slice(-2).map((row) => [row.causedBy, row.status, row.reason])).toEqual([
      ["agency-a", "sent", "demo-inbox"],
      ["admin-1", "sent", "demo-inbox"],
    ]);
  });

  it("the share is each person's own, per UTC day, and the admin has none", async () => {
    mailjet();
    const fetchMock = fetchWith(ok);
    await causedToday(DAILY_SEND_CAP_PER_PERSON, "agency-a");
    await causedToday(DAILY_SEND_CAP_PER_PERSON, "nurse-1", sql`now() - interval '2 days'`);
    await causedToday(DAILY_SEND_CAP_PER_PERSON + 5, "admin-1");
    await claim("shift-1"); // nurse-1: yesterday's do not count, and the agency's are not hers
    await cancel("shift-2", "agency-a", "advance"); // agency-a is at its share: held
    await cancel("shift-1", "admin-1", "advance"); // the admin is only under the day's cap: sent to the nurse and the agency
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect((await rows()).slice(-5).map((row) => [row.causedBy, row.status, row.reason])).toEqual([
      ["nurse-1", "sent", "demo-inbox"],
      ["nurse-1", "sent", "demo-inbox"],
      ["agency-a", "held", "person-daily-cap"],
      ["admin-1", "sent", "demo-inbox"],
      ["admin-1", "sent", "demo-inbox"],
    ]);
  });

  it("yesterday's sends do not count against today", async () => {
    mailjet();
    const fetchMock = fetchWith(ok);
    await sentToday(DAILY_SEND_CAP, "sent", sql`now() - interval '2 days'`);
    await claim("shift-1");
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  const failures: [string, () => Promise<Response>, string][] = [
    ["a 401", () => Promise.resolve(Response.json({}, { status: 401 })), "http-401"],
    ["a 429", () => Promise.resolve(Response.json({}, { status: 429 })), "http-429"],
    ["a timeout", () => Promise.reject(new DOMException("timed out", "TimeoutError")), "timeout"],
    ["a status that is not success", () => Promise.resolve(Response.json({ Messages: [{ Status: "error", Errors: [{ ErrorCode: "mj-0004" }] }] })), "rejected-mj-0004"],
  ];
  it.each(failures)("%s marks the rows failed, and the claim's answer and change are untouched", async (_name, respond, reason) => {
    mailjet();
    const fetchMock = fetchWith(respond);
    const answered = await claim("shift-1");
    expect(answered).toMatchObject({ status: 200, body: SHIFT_1 });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2); // no retry
    expect((await rows()).map((row) => [row.status, row.reason])).toEqual([["failed", reason], ["failed", reason]]);
    const [held] = await db.select({ status: shifts.status, claimedBy: shifts.claimedBy }).from(shifts).where(eq(shifts.id, "shift-1"));
    expect(held).toEqual({ status: "filled", claimedBy: "nurse-1" });
  });

  it("a send that throws never reaches the caller", async () => {
    mailjet();
    fetchWith(() => Promise.reject(new Error("boom")));
    expect((await claim("shift-1")).status).toBe(200);
    await expect(flush()).resolves.toBeUndefined();
    expect((await rows()).map((row) => row.reason)).toEqual(["network", "network"]);
  });

  it("writes nothing and sends nothing when the claim is refused", async () => {
    mailjet();
    const fetchMock = fetchWith(ok);
    expect((await claim("shift-1", "nurse-2")).status).toBe(403);
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });

  it("when the email rows cannot be written, nothing is sent and the claim still answers 200", async () => {
    mailjet();
    const fetchMock = fetchWith(ok);
    await db.execute(sql`alter table email_log add constraint boom check (false)`);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect((await claim("shift-1")).status).toBe(200);
      await flush();
    } finally {
      vi.restoreAllMocks();
      await db.execute(sql`alter table email_log drop constraint boom`);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });

  it("sends a cancel's and a credential review's emails after their answers too", async () => {
    mailjet();
    const fetchMock = fetchWith(ok);
    expect((await cancel("shift-2", "agency-a", "advance")).status).toBe(200);
    await flush();
    expect(sentTo(fetchMock).map((call) => call.Subject)).toEqual(["[demo] Cancelled: your LPN shift with Sunrise Health Staffing on 2026-10-03"]);
    const id = await upload_();
    expect((await decide(id, "approved")).status).toBe(200);
    await flush();
    expect(sentTo(fetchMock).at(-1)?.Subject).toBe("[demo] Your credential was approved");
    expect((await rows()).every((row) => row.status === "sent")).toBe(true);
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
