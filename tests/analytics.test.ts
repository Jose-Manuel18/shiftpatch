import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as deletePreference, GET as getPreference, PATCH as patchPreference, POST as postPreference, PUT as putPreference } from "@/app/api/me/analytics/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as review } from "@/app/api/credentials/[id]/review/route";
import { POST as upload } from "@/app/api/credentials/route";
import { POST as cancelShift } from "@/app/api/shifts/[id]/cancel/route";
import { POST as claimShift } from "@/app/api/shifts/[id]/claim/route";
import { POST as postShift } from "@/app/api/shifts/route";
import { db } from "@/db/client";
import { auditLog, users } from "@/db/schema";
import { agencyPseudonym, analyticsSecret, MIN_SECRET_LENGTH, userPseudonym } from "@/lib/analytics/pseudonym";
import { SERVER_SCHEMA } from "@/lib/analytics/schema";
import { buildMessage } from "@/lib/analytics/server";
import { consentRequired, isOptedOut, privacySignal } from "@/lib/analytics/signals";
import { call, callJson, type SeedUser } from "./api";

// `after()` only runs inside a request. Here it keeps the callback, so a test can say "the answer is out" and then "now it sends".
const afterCallbacks: (() => unknown)[] = [];
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (callback: () => unknown) => void afterCallbacks.push(callback) }));
const flush = async () => {
  while (afterCallbacks.length > 0) await afterCallbacks.shift()?.();
};

const SECRET = "analytics-secret-analytics-secret-1234";
const OTHER_SECRET = "another-secret-another-secret-another-1";

/** What posthog-node posted: the address, the key and each event. The real library runs, only `fetch` is ours. */
type Posted = { url: string; authorization: string; batch: { event: string; distinct_id: string; properties: Record<string, unknown>; options?: Record<string, unknown> }[]; text: string };
let posted: Posted[] = [];
let fetchBehaviour: () => Promise<Response> = async () => new Response("{}", { status: 200 });

const sent = () => posted.flatMap((request) => request.batch);
const allText = () => JSON.stringify(posted);

beforeEach(() => {
  posted = [];
  fetchBehaviour = async () => new Response("{}", { status: 200 });
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
  vi.stubEnv("ANALYTICS_ID_SECRET", SECRET);
  vi.stubEnv("ANALYTICS_REQUIRE_CONSENT", "");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      const text = typeof init.body === "string" ? init.body : "";
      posted.push({ url, authorization: headers.get("authorization") ?? "", batch: (JSON.parse(text || "{}") as { batch?: Posted["batch"] }).batch ?? [], text });
      return fetchBehaviour();
    }),
  );
});

afterEach(() => {
  afterCallbacks.length = 0;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const claim = (id: string, as: SeedUser = "nurse-1", headers?: Record<string, string>) =>
  callJson(claimShift, "POST", `/api/shifts/${id}/claim`, { as, params: { id }, headers });
const cancel = (id: string, as: SeedUser, reason: "no-show" | "advance" = "advance") =>
  callJson(cancelShift, "POST", `/api/shifts/${id}/cancel`, { as, params: { id }, body: { reason } });
const post = (as: SeedUser = "agency-a") => callJson(postShift, "POST", "/api/shifts", { as, body: { role: "RN", date: "2026-12-01", startTime: "07:00", endTime: "19:00" } });
const uploadFile = (fileName = "tb-result-maria-lopez.pdf") => {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(Buffer.from("%PDF-1.4 positive result"))], fileName));
  form.set("expiresOn", "2027-06-30");
  return callJson(upload, "POST", "/api/credentials", { as: "nurse-1", form });
};
const decide = (id: string, decision: "approved" | "rejected") => callJson(review, "POST", `/api/credentials/${id}/review`, { as: "admin-1", params: { id }, body: { decision } });
const signIn = (email = "maria.lopez@example.com", headers?: Record<string, string>) =>
  callJson(login, "POST", "/api/auth/login", { body: { email, password: "Trial2026!" }, headers });
const getMine = (as?: SeedUser, headers?: Record<string, string>) => callJson(getPreference, "GET", "/api/me/analytics", { as, headers });
const setMine = (as: SeedUser | undefined, body: unknown, headers?: Record<string, string>) => callJson(putPreference, "PUT", "/api/me/analytics", { as, body, headers });

describe("the pseudonym", () => {
  const expected = (kind: string, id: string, secret = SECRET) => createHmac("sha256", secret).update(`${kind}:${id}`).digest("hex").slice(0, 32);

  it("is the HMAC-SHA256 of the id with the secret, in hex, cut to 32 characters", () => {
    expect(userPseudonym("nurse-1")).toBe(expected("user", "nurse-1"));
    expect(userPseudonym("nurse-1")).toMatch(/^[0-9a-f]{32}$/);
  });

  it("is the same for the same id, and different for another id or another secret", () => {
    expect(userPseudonym("nurse-1")).toBe(userPseudonym("nurse-1"));
    expect(userPseudonym("nurse-1")).not.toBe(userPseudonym("nurse-2"));
    expect(userPseudonym("nurse-1", { ANALYTICS_ID_SECRET: OTHER_SECRET })).not.toBe(userPseudonym("nurse-1"));
  });

  it("an agency's group key is never equal to the same id's person pseudonym", () => {
    expect(agencyPseudonym("agency-a")).toBe(expected("agency", "agency-a"));
    expect(agencyPseudonym("agency-a")).not.toBe(userPseudonym("agency-a"));
  });

  it("does not contain the id, and an id cannot be found from it without the secret", () => {
    for (const id of ["nurse-1", "agency-a", "admin-1"]) {
      expect(userPseudonym(id)).not.toContain(id);
      expect(userPseudonym(id)).not.toBe(createHmac("sha256", "").update(id).digest("hex").slice(0, 32));
    }
  });

  it("without the secret, or with one that is too short, nobody is identified", () => {
    expect(userPseudonym("nurse-1", {})).toBeUndefined();
    expect(agencyPseudonym("agency-a", {})).toBeUndefined();
    expect(userPseudonym("nurse-1", { ANALYTICS_ID_SECRET: "" })).toBeUndefined();
    expect(userPseudonym("nurse-1", { ANALYTICS_ID_SECRET: "x".repeat(MIN_SECRET_LENGTH - 1) })).toBeUndefined();
    expect(analyticsSecret({ ANALYTICS_ID_SECRET: "x".repeat(MIN_SECRET_LENGTH) })).toBeDefined();
  });
});

describe("who may be measured", () => {
  it("Sec-GPC: 1 and DNT: 1 are privacy signals, and nothing else is", () => {
    const has = (headers: Record<string, string>) => privacySignal(new Headers(headers));
    expect(has({ "Sec-GPC": "1" })).toBe(true);
    expect(has({ DNT: "1" })).toBe(true);
    expect(has({ "Sec-GPC": "1", DNT: "0" })).toBe(true);
    expect(has({})).toBe(false);
    expect(has({ "Sec-GPC": "0" })).toBe(false);
    expect(has({ DNT: "0" })).toBe(false);
    expect(has({ DNT: "unspecified" })).toBe(false);
  });

  it("consent is required only when ANALYTICS_REQUIRE_CONSENT says so, and by default it is not", () => {
    expect(consentRequired({})).toBe(false);
    expect(consentRequired({ ANALYTICS_REQUIRE_CONSENT: "" })).toBe(false);
    expect(consentRequired({ ANALYTICS_REQUIRE_CONSENT: "false" })).toBe(false);
    for (const on of ["1", "true", "TRUE", " yes ", "on"]) expect(consentRequired({ ANALYTICS_REQUIRE_CONSENT: on }), on).toBe(true);
  });

  it("the person's own choice wins, and with no choice the deployment's default decides", () => {
    expect(isOptedOut(true, false)).toBe(true);
    expect(isOptedOut(false, true)).toBe(false);
    expect(isOptedOut(null, false)).toBe(false);
    expect(isOptedOut(null, true)).toBe(true);
    expect(isOptedOut(undefined, true)).toBe(true);
  });
});

describe("buildMessage: what goes to PostHog", () => {
  const nurse = { id: "nurse-1", role: "nurse" } as const;

  it("names the person by the pseudonym and the agency by its group, with fixed words as properties", () => {
    const message = buildMessage(nurse, { name: "shift_claimed", agencyId: "agency-a" });
    expect(message).toEqual({
      distinctId: userPseudonym("nurse-1"),
      event: "shift_claimed",
      properties: { role: "nurse" },
      groups: { agency: agencyPseudonym("agency-a") },
    });
  });

  it("an agency's own events carry its own group", () => {
    expect(buildMessage({ id: "agency-b", role: "agency" }, { name: "shift_posted" }).groups).toEqual({ agency: agencyPseudonym("agency-b") });
    expect(buildMessage({ id: "agency-b", role: "agency" }, { name: "signed_in" }).groups).toEqual({ agency: agencyPseudonym("agency-b") });
  });

  it("a nurse's or the admin's own events carry no group", () => {
    expect(buildMessage(nurse, { name: "signed_in" }).groups).toBeUndefined();
    expect(buildMessage({ id: "admin-1", role: "admin" }, { name: "credential_reviewed", result: "approved" }).groups).toBeUndefined();
  });

  it("keeps only what the schema allows: anything smuggled in, and any value that is not one of the fixed words, is left out", () => {
    const smuggled = { name: "shift_cancelled", reason: "she is sick", agencyId: "agency-a", fileName: "tb.pdf", email: "maria@example.com", shiftId: "shift-1" } as never;
    expect(buildMessage(nurse, smuggled).properties).toEqual({ role: "nurse" });
    expect(buildMessage(nurse, { name: "claim_refused", status: 200 }).properties).toEqual({ role: "nurse" });
    expect(buildMessage(nurse, { name: "claim_refused", status: 409 }).properties).toEqual({ role: "nurse", status: 409 });
    expect(buildMessage({ id: "nurse-1", role: "Maria Lopez" as never }, { name: "signed_in" }).properties).toEqual({});
  });

  it("with no secret the event is anonymous: a random id, no person profile, no group, nothing to link it to anyone", () => {
    const message = buildMessage(nurse, { name: "shift_claimed", agencyId: "agency-a" }, {});
    expect(message).toEqual({ event: "shift_claimed", properties: { role: "nurse" } });
  });

  it("every server event is in the schema, and none carries a property that is free text", () => {
    expect(Object.keys(SERVER_SCHEMA).sort()).toEqual(["claim_refused", "credential_reviewed", "credential_uploaded", "shift_cancelled", "shift_claimed", "shift_deleted", "shift_posted", "signed_in"]);
    for (const properties of Object.values(SERVER_SCHEMA)) expect(Object.keys(properties).every((key) => ["role", "status", "reason", "result"].includes(key))).toBe(true);
  });
});

describe("events are sent from the server, after the answer", () => {
  it("a claim answers first, and only then does anything go to PostHog (one event, with its agency group)", async () => {
    const { status, body } = await claim("shift-1");
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: "shift-1", status: "filled", claimedBy: "nurse-1" });
    expect(posted).toEqual([]); // the answer is out, the report is waiting
    expect(afterCallbacks.length).toBeGreaterThan(0);

    await flush();
    expect(posted).toHaveLength(1);
    expect(posted[0].url).toBe("https://us.i.posthog.com/i/v1/analytics/events");
    expect(posted[0].authorization).toBe("Bearer phc_test");
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({
      event: "shift_claimed",
      distinct_id: userPseudonym("nurse-1"),
      properties: { role: "nurse", $groups: { agency: agencyPseudonym("agency-a") }, $geoip_disable: true },
    });
  });

  it("a refused claim reports its status only, after the answer, and the answer is the same refusal", async () => {
    const expired = await claim("shift-1", "nurse-2");
    expect(expired).toMatchObject({ status: 403, body: { error: "Credential expired, cannot claim shift" } });
    const taken = await claim("shift-2");
    expect(taken).toMatchObject({ status: 409, body: { error: "Shift is no longer open" } });
    const missing = await claim("shift-99");
    expect(missing).toMatchObject({ status: 404, body: { error: "Shift not found" } });
    expect(posted).toEqual([]);

    await flush();
    expect(sent().map(({ event, properties }) => [event, properties.status, properties.role])).toEqual([
      ["claim_refused", 403, "nurse"],
      ["claim_refused", 409, "nurse"],
      ["claim_refused", 404, "nurse"],
    ]);
    expect(sent()[0].distinct_id).toBe(userPseudonym("nurse-2"));
    expect(sent()[0].properties.$groups).toEqual({ agency: agencyPseudonym("agency-a") });
    expect(sent()[2].properties.$groups).toBeUndefined(); // an unknown shift has no agency
  });

  it("a cancel reports the reason and the actor's role; a post, an upload, a review and a sign-in report that they happened", async () => {
    expect((await cancel("shift-2", "agency-a", "no-show")).status).toBe(200);
    expect((await post("agency-b")).status).toBe(201);
    const uploaded = await uploadFile();
    expect(uploaded.status).toBe(201);
    expect((await decide((uploaded.body as { id: string }).id, "rejected")).status).toBe(200);
    expect((await signIn("admin@sunrisehealth.example")).status).toBe(200);
    expect(posted).toEqual([]);

    await flush();
    expect(sent().map(({ event, distinct_id, properties }) => ({ event, who: distinct_id, properties }))).toEqual([
      { event: "shift_cancelled", who: userPseudonym("agency-a"), properties: { role: "agency", reason: "no-show", $groups: { agency: agencyPseudonym("agency-a") }, ...geo } },
      { event: "shift_posted", who: userPseudonym("agency-b"), properties: { role: "agency", $groups: { agency: agencyPseudonym("agency-b") }, ...geo } },
      { event: "credential_uploaded", who: userPseudonym("nurse-1"), properties: { role: "nurse", ...geo } },
      { event: "credential_reviewed", who: userPseudonym("admin-1"), properties: { role: "admin", result: "rejected", ...geo } },
      { event: "signed_in", who: userPseudonym("agency-a"), properties: { role: "agency", $groups: { agency: agencyPseudonym("agency-a") }, ...geo } },
    ]);
  });

  it("nothing that names a person, a record, a file or a document is in what is sent", async () => {
    await claim("shift-1");
    await cancel("shift-1", "agency-a", "advance");
    const uploaded = await uploadFile("tb-result-maria-lopez.pdf");
    await decide((uploaded.body as { id: string }).id, "approved");
    await post();
    await signIn();
    await claim("shift-3", "nurse-2");
    await flush();
    expect(sent().length).toBeGreaterThanOrEqual(6);
    const text = allText();
    for (const leak of ["nurse-1", "nurse-2", "agency-a", "agency-b", "admin-1", "shift-1", "shift-3", "cred-", "Maria", "Lopez", "maria.lopez", "James", "Sunrise", "Metro", "tb-result", ".pdf", "positive", "2027-06-30", "2026-12-01", "Trial2026"]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it("nothing counts twice: one action is one event, and the browser has no copy of any of them", async () => {
    await claim("shift-1");
    await cancel("shift-1", "nurse-1");
    await flush();
    expect(sent().map(({ event }) => event)).toEqual(["shift_claimed", "shift_cancelled"]);
  });

  it("a request that is not signed in, or not allowed, or a spec answer that did not change anything, reports nothing", async () => {
    await callJson(claimShift, "POST", "/api/shifts/shift-1/claim", { params: { id: "shift-1" } }); // no token
    await claim("shift-1", "agency-a"); // an agency cannot claim: a 403 before the claim starts
    await cancel("shift-1", "nurse-2"); // not claimed, not theirs
    await signIn("maria.lopez@example.com").then(() => undefined);
    await callJson(login, "POST", "/api/auth/login", { body: { email: "maria.lopez@example.com", password: "wrong" } });
    await flush();
    expect(sent().map(({ event }) => event)).toEqual(["signed_in"]); // only the real sign-in
  });

  it("a change that was refused or failed reports nothing: only a saved change is an event", async () => {
    expect((await callJson(postShift, "POST", "/api/shifts", { as: "agency-a", body: { role: "RN", date: "not a date", startTime: "07:00", endTime: "19:00" } })).status).toBe(400);
    expect((await callJson(postShift, "POST", "/api/shifts", { as: "nurse-1", body: { role: "RN", date: "2026-12-01", startTime: "07:00", endTime: "19:00" } })).status).toBe(403);
    const form = new FormData();
    form.set("file", new File([new Uint8Array(Buffer.from("not a pdf"))], "notes.txt"));
    form.set("expiresOn", "2027-06-30");
    expect((await callJson(upload, "POST", "/api/credentials", { as: "nurse-1", form })).status).toBe(400);
    expect((await decide("cred-99", "approved")).status).toBe(404);
    expect((await decide("cred-1", "approved")).status).toBe(409); // already reviewed
    expect((await cancel("shift-1", "agency-a")).status).toBe(409); // not claimed
    await flush();
    expect(posted).toEqual([]);
  });

  it("no key means nothing is queued or sent", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
    await claim("shift-1");
    await signIn();
    expect(afterCallbacks).toHaveLength(0);
    await flush();
    expect(posted).toEqual([]);
  });

  it("with no secret, events still count but are anonymous", async () => {
    vi.stubEnv("ANALYTICS_ID_SECRET", "");
    await claim("shift-1");
    await flush();
    expect(sent()).toHaveLength(1);
    expect(sent()[0].event).toBe("shift_claimed");
    expect(sent()[0].distinct_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent()[0].options).toMatchObject({ process_person_profile: false });
    expect(sent()[0].properties).toMatchObject({ role: "nurse" });
    expect(sent()[0].properties.$groups).toBeUndefined();
    expect(allText()).not.toContain("nurse-1");
  });
});

const geo = { $geoip_disable: true, $is_server: true, $lib: "posthog-node", $lib_version: expect.any(String) as unknown as string };

describe("PostHog failing never changes an answer", () => {
  const answers = async () => {
    const results = [await claim("shift-1"), await claim("shift-2"), await cancel("shift-1", "nurse-1"), await post(), await signIn()];
    return results.map(({ status, body }) => ({ status, body }));
  };

  it("a network failure, a 500 and a thrown error all leave the answers exactly as they are, and sending never throws", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
    const baseline = await answers();
    // Reset to the seed between runs.
    const { seed } = await import("@/db/seed");

    for (const behaviour of [
      async () => Promise.reject(new TypeError("fetch failed")),
      async () => new Response("down", { status: 500 }),
      async () => new Response("slow down", { status: 429, headers: { "Retry-After": "1" } }),
      () => {
        throw new Error("boom");
      },
    ]) {
      await seed(db as never);
      vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
      fetchBehaviour = behaviour as () => Promise<Response>;
      posted = [];
      const failing = await answers();
      expect(failing.map(({ status }) => status)).toEqual(baseline.map(({ status }) => status));
      // The sign-in answer has a fresh token each time: compare the rest.
      for (const [i, answer] of failing.entries()) {
        if (i === failing.length - 1) expect((answer.body as { user: unknown }).user).toEqual((baseline[i].body as { user: unknown }).user);
        else if (i !== 3) expect(answer.body).toEqual(baseline[i].body);
      }
      await expect(flush()).resolves.toBeUndefined();
      expect(posted.length).toBeGreaterThan(0); // it did try
      vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
    }
  });

  it("the data is saved whatever PostHog does", async () => {
    fetchBehaviour = async () => Promise.reject(new TypeError("fetch failed"));
    expect((await claim("shift-1")).status).toBe(200);
    await flush();
    const [row] = await db.select().from((await import("@/db/schema")).shifts).where(eq((await import("@/db/schema")).shifts.id, "shift-1"));
    expect(row).toMatchObject({ status: "filled", claimedBy: "nurse-1" });
  });

  it("logs only the kind of error, never the message that could carry the event", async () => {
    fetchBehaviour = async () => Promise.reject(new TypeError("secret event body"));
    await claim("shift-1");
    await flush();
    for (const [first, ...rest] of vi.mocked(console.error).mock.calls) expect(JSON.stringify([first, ...rest])).not.toContain("secret event body");
  });
});

describe("opt-out, and browser signals", () => {
  it("a person who opted out sends nothing, from any route, and others are not affected", async () => {
    expect((await setMine("nurse-1", { optOut: true })).status).toBe(200);
    await claim("shift-1"); // nurse-1: opted out
    await cancel("shift-1", "nurse-1");
    await signIn("maria.lopez@example.com");
    await uploadFile();
    await flush();
    expect(posted).toEqual([]);

    await post("agency-a"); // another person, still measured
    await flush();
    expect(sent().map(({ event }) => event)).toEqual(["shift_posted"]);
  });

  it("turning it back on sends again, and it is a switch per person", async () => {
    await setMine("nurse-1", { optOut: true });
    await setMine("nurse-1", { optOut: false });
    await claim("shift-1");
    await flush();
    expect(sent().map(({ event }) => event)).toEqual(["shift_claimed"]);
  });

  it("Sec-GPC: 1 or DNT: 1 on the request sends nothing and does not even queue a report", async () => {
    const signals: Record<string, string>[] = [{ "Sec-GPC": "1" }, { DNT: "1" }];
    for (const headers of signals) {
      await claim("shift-1", "nurse-1", headers);
      expect(afterCallbacks, JSON.stringify(headers)).toHaveLength(0);
      await flush();
      expect(posted).toEqual([]);
      const { seed } = await import("@/db/seed");
      await seed(db as never);
    }
    await signIn("maria.lopez@example.com", { "Sec-GPC": "1" });
    await flush();
    expect(posted).toEqual([]);
  });

  it("DNT: 0 and Sec-GPC: 0 do not stop it", async () => {
    await claim("shift-1", "nurse-1", { DNT: "0", "Sec-GPC": "0" });
    await flush();
    expect(sent()).toHaveLength(1);
  });

  it("a signal wins even over someone who switched measuring on", async () => {
    vi.stubEnv("ANALYTICS_REQUIRE_CONSENT", "true");
    await setMine("nurse-1", { optOut: false });
    await claim("shift-1", "nurse-1", { "Sec-GPC": "1" });
    await flush();
    expect(posted).toEqual([]);
  });

  it("ANALYTICS_REQUIRE_CONSENT: nobody is measured until they say yes, and a no is a no", async () => {
    vi.stubEnv("ANALYTICS_REQUIRE_CONSENT", "true");
    await claim("shift-1");
    await signIn();
    await flush();
    expect(posted).toEqual([]);

    await setMine("nurse-1", { optOut: false }); // consent given
    await cancel("shift-1", "nurse-1");
    await flush();
    expect(sent().map(({ event }) => event)).toEqual(["shift_cancelled"]);

    posted = [];
    await setMine("nurse-1", { optOut: true }); // taken back
    await claim("shift-1");
    await flush();
    expect(posted).toEqual([]);
  });
});

describe("GET and PUT /api/me/analytics", () => {
  it("needs a sign-in (401), for both methods, and writes nothing to the audit log for a stranger", async () => {
    expect(await getMine(undefined)).toMatchObject({ status: 401, body: { error: "Not signed in" } });
    expect(await setMine(undefined, { optOut: true })).toMatchObject({ status: 401, body: { error: "Not signed in" } });
    expect(await db.select().from(auditLog)).toEqual([]);
  });

  it("answers { optOut, analyticsId, agencyGroup }: a pseudonym, never the id, never cached", async () => {
    const nurse = await getMine("nurse-1");
    expect(nurse.status).toBe(200);
    expect(nurse.headers.get("cache-control")).toBe("private, no-store");
    expect(nurse.body).toEqual({ optOut: false, analyticsId: userPseudonym("nurse-1"), agencyGroup: null });
    expect(JSON.stringify(nurse.body)).not.toContain("nurse-1");

    const agency = await getMine("agency-a");
    expect(agency.body).toEqual({ optOut: false, analyticsId: userPseudonym("agency-a"), agencyGroup: agencyPseudonym("agency-a") });
    expect((await getMine("admin-1")).body).toEqual({ optOut: false, analyticsId: userPseudonym("admin-1"), agencyGroup: null });
  });

  it("PUT saves the choice for the signed-in person only, and answers with the new state", async () => {
    const saved = await setMine("nurse-1", { optOut: true });
    expect(saved).toMatchObject({ status: 200, body: { optOut: true, analyticsId: null, agencyGroup: null } });
    expect((await getMine("nurse-1")).body).toEqual({ optOut: true, analyticsId: null, agencyGroup: null });
    expect((await getMine("nurse-2")).body).toMatchObject({ optOut: false });
    const rows = await db.select({ id: users.id, choice: users.analyticsOptOut }).from(users);
    expect(Object.fromEntries(rows.map((row) => [row.id, row.choice]))).toEqual({ "agency-a": null, "agency-b": null, "nurse-1": true, "nurse-2": null, "admin-1": null });
  });

  it("a person is never named by a body: there is no way to change another person's switch", async () => {
    await setMine("nurse-1", { optOut: true, userId: "nurse-2", id: "nurse-2" });
    expect((await getMine("nurse-2")).body).toMatchObject({ optOut: false });
  });

  it("writes an audit row for every change (rule 33), with the choice and nothing else", async () => {
    await setMine("nurse-1", { optOut: true });
    await setMine("nurse-1", { optOut: false });
    const rows = await db.select().from(auditLog);
    expect(rows.map(({ actorId, action, outcome, detail }) => ({ actorId, action, outcome, detail }))).toEqual([
      { actorId: "nurse-1", action: "me.analytics", outcome: "ok", detail: { optOut: true } },
      { actorId: "nurse-1", action: "me.analytics", outcome: "ok", detail: { optOut: false } },
    ]);
  });

  it("a bad body is a 400 in the error shape, logged for a signed-in user (rule 33), and changes nothing", async () => {
    for (const body of [{}, { optOut: "yes" }, { optOut: 1 }, { optOut: null }, []]) {
      const answer = await setMine("nurse-1", body);
      expect(answer.status, JSON.stringify(body)).toBe(400);
      expect(Object.keys(answer.body as object)).toEqual(["error"]);
    }
    const notJson = await call(putPreference, "PUT", "/api/me/analytics", { as: "nurse-1", headers: { "content-type": "application/json" } });
    expect(notJson.status).toBe(400);
    const rows = await db.select().from(auditLog);
    expect(rows).toHaveLength(6);
    expect(rows.every((row) => row.outcome === "denied" && row.actorId === "nurse-1" && row.action === "PUT /api/me/analytics")).toBe(true);
    expect((await getMine("nurse-1")).body).toMatchObject({ optOut: false });
  });

  it("a cookie sign-in changing it from another origin is refused (403), like every route", async () => {
    const answer = await callJson(putPreference, "PUT", "/api/me/analytics", { cookie: "nurse-1", body: { optOut: true }, headers: { origin: "https://evil.example" } });
    expect(answer).toMatchObject({ status: 403, body: { error: "Forbidden" } });
    expect((await getMine("nurse-1")).body).toMatchObject({ optOut: false });
    const own = await callJson(putPreference, "PUT", "/api/me/analytics", { cookie: "nurse-1", body: { optOut: true }, headers: { origin: "http://test" } });
    expect(own.status).toBe(200);
  });

  it("other methods are a 405 in the error shape", async () => {
    for (const [method, handler] of [["POST", postPreference], ["DELETE", deletePreference], ["PATCH", patchPreference]] as const) {
      const answer = await call(async () => handler(), method, "/api/me/analytics", { as: "nurse-1" });
      expect(answer.status, method).toBe(405);
      expect(await answer.json()).toEqual({ error: "Method not allowed" });
    }
  });

  it("with no secret nobody is named; with ANALYTICS_REQUIRE_CONSENT the default is opted out; a browser signal names nobody", async () => {
    vi.stubEnv("ANALYTICS_ID_SECRET", "");
    expect((await getMine("agency-a")).body).toEqual({ optOut: false, analyticsId: null, agencyGroup: null });
    vi.stubEnv("ANALYTICS_ID_SECRET", SECRET);
    expect((await getMine("agency-a", { "Sec-GPC": "1" })).body).toEqual({ optOut: false, analyticsId: null, agencyGroup: null });
    vi.stubEnv("ANALYTICS_REQUIRE_CONSENT", "true");
    expect((await getMine("nurse-1")).body).toEqual({ optOut: true, analyticsId: null, agencyGroup: null });
    expect((await setMine("nurse-1", { optOut: false })).body).toEqual({ optOut: false, analyticsId: userPseudonym("nurse-1"), agencyGroup: null });
  });

  it("the route itself sends nothing to PostHog", async () => {
    await getMine("nurse-1");
    await setMine("nurse-1", { optOut: true });
    await setMine("nurse-1", { optOut: false });
    await flush();
    expect(posted).toEqual([]);
  });
});
