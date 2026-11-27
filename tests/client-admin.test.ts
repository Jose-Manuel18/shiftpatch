import { describe, expect, it } from "vitest";
import {
  actorText,
  auditExportHref,
  badgeWords,
  canReview,
  countByValue,
  detailText,
  EMAIL_KIND_LABELS,
  emailModeText,
  emailReasonText,
  REVIEW_MESSAGES,
  reopenedShiftIds,
  zoneLabel,
} from "@/lib/client/admin";
import { formatStamp } from "@/lib/client/shift-time";

describe("the status badge (PENDING.md item 3)", () => {
  it("shows only the real status when nothing was cancelled", () => {
    expect(badgeWords("open", false)).toEqual(["open"]);
    expect(badgeWords("filled", false)).toEqual(["filled"]);
  });

  it("adds cancelled to an open shift that a cancel reopened, so the badge reads 'open cancelled'", () => {
    expect(badgeWords("open", true).join(" ")).toBe("open cancelled");
  });

  it("drops the mark once a nurse claimed the shift again", () => {
    expect(badgeWords("filled", true)).toEqual(["filled"]);
  });
});

describe("reviewing a credential", () => {
  it("only a pending upload can be reviewed", () => {
    expect(canReview({ status: "pending" })).toBe(true);
    expect(canReview({ status: "approved" })).toBe(false);
    expect(canReview({ status: "rejected" })).toBe(false);
  });

  it("uses the fixed success lines", () => {
    expect(REVIEW_MESSAGES).toEqual({ approved: "Credential approved", rejected: "Credential rejected" });
  });
});

describe("reopenedShiftIds", () => {
  const answer = (ids: string[], total?: number) => ({ data: { cancellations: ids.map((shiftId) => ({ shiftId })) }, total: total ?? ids.length });

  it("asks nothing when no shift is open", async () => {
    const calls: unknown[] = [];
    const found = await reopenedShiftIds([], async (query) => (calls.push(query), answer([])));
    expect(found.size).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it("makes one call with every open id of the page and returns the ones with a cancellation", async () => {
    const calls: Record<string, unknown>[] = [];
    const found = await reopenedShiftIds(["shift-2", "shift-3", "shift-9"], async (query) => (calls.push(query), answer(["shift-2", "shift-2"], 2)));
    expect(calls).toEqual([{ shiftId: "shift-2,shift-3,shift-9", limit: 100, offset: 0 }]);
    expect([...found]).toEqual(["shift-2"]);
  });

  it("asks for the next page only when the server says there are more cancellations than it sent", async () => {
    const calls: Record<string, unknown>[] = [];
    const first = Array.from({ length: 100 }, () => "shift-1");
    const found = await reopenedShiftIds(["shift-1", "shift-2"], async (query) => {
      calls.push(query);
      return query.offset === 0 ? answer(first, 101) : answer(["shift-2"], 101);
    });
    expect(calls.map((call) => call.offset)).toEqual([0, 100]);
    expect([...found].sort()).toEqual(["shift-1", "shift-2"]);
  });

  it("lets the server's failure through, so the list says it did not load instead of printing a wrong badge", async () => {
    await expect(reopenedShiftIds(["shift-1"], async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
  });

  it("ignores an answer that is not shaped like cancellations", async () => {
    const found = await reopenedShiftIds(["shift-1"], async () => ({ data: { nope: true }, total: 0 }));
    expect(found.size).toBe(0);
  });
});

describe("countByValue", () => {
  it("counts each value and adds an 'all' that is their sum", async () => {
    const asked: string[] = [];
    const counts = await countByValue(["pending", "approved", "rejected"], async (value) => (asked.push(value), { pending: 3, approved: 5, rejected: 0 }[value] ?? 0));
    expect(counts).toEqual({ pending: 3, approved: 5, rejected: 0, all: 8 });
    expect(asked).toEqual(["pending", "approved", "rejected"]);
  });
});

describe("times", () => {
  it("prints an instant on the viewer's clock as date and time", () => {
    const local = new Date(2026, 10, 26, 14, 7, 12);
    expect(formatStamp(local.toISOString())).toBe("2026-11-26 14:07:12");
  });

  it("prints what it cannot read as it came", () => {
    expect(formatStamp("not a date")).toBe("not a date");
  });

  it("names the zone with a real minus sign and a two-digit hour", () => {
    expect(zoneLabel(-240)).toBe("UTC−04:00");
    expect(zoneLabel(0)).toBe("UTC+00:00");
    expect(zoneLabel(330)).toBe("UTC+05:30");
  });
});

describe("the audit log's cells", () => {
  it("prints the detail as one line of JSON, and nothing when there is none", () => {
    expect(detailText({ reason: "no-show", previousNurseId: "nurse-1" })).toBe('{"reason":"no-show","previousNurseId":"nurse-1"}');
    expect(detailText(null)).toBe("");
    expect(detailText(undefined)).toBe("");
    expect(detailText({})).toBe("");
  });

  it("names the actor, falls back to the id, and says 'Not signed in' for a failed sign-in with no account", () => {
    expect(actorText({ actorId: "admin-1", actorName: "Alex Kim" })).toEqual({ text: "Alex Kim", known: true });
    expect(actorText({ actorId: "nurse-9", actorName: null })).toEqual({ text: "nurse-9", known: true });
    expect(actorText({ actorId: null, actorName: null })).toEqual({ text: "Not signed in", known: false });
  });
});

describe("export links", () => {
  it("carries the audit log's search, outcome and sort, and no paging", () => {
    expect(auditExportHref({ q: " login ", filter: "denied", sort: "-createdAt" })).toBe("/api/audit-log/export?q=login&outcome=denied&sort=-createdAt");
  });

  it("leaves out an empty search, the 'all' outcome and an empty sort", () => {
    expect(auditExportHref({ q: "", filter: "all", sort: "" })).toBe("/api/audit-log/export");
  });
});

describe("the email log's words", () => {
  it("says why an email is held, sent or failed, in plain words", () => {
    expect(emailReasonText("held", "no-sending-service")).toBe("No sending service is connected");
    expect(emailReasonText("held", "reserved-address")).toBe("Reserved address: it can never receive mail");
    expect(emailReasonText("held", "daily-cap")).toBe("Daily sending limit reached");
    expect(emailReasonText("held", "sending")).toBe("Being sent");
    expect(emailReasonText("sent", "demo-inbox")).toBe("Sent to the demo inbox, not to this address");
    expect(emailReasonText("sent", null)).toBe("Sent to the recipient");
    expect(emailReasonText("failed", "timeout")).toBe("Could not send: no answer in time");
    expect(emailReasonText("failed", "http-401")).toBe("Could not send: the service refused our key");
    expect(emailReasonText("failed", "http-429")).toBe("Could not send: the service's own limit was reached");
    expect(emailReasonText("failed", "rejected-mj-0013")).toBe("Could not send (rejected-mj-0013)");
  });

  it("shows an unknown reason as the server sent it, and says nothing when there is none", () => {
    expect(emailReasonText("held", "something-new")).toBe("something-new");
    expect(emailReasonText("held", null)).toBe("");
  });

  it("says which mode is on, in one line, without an address", () => {
    expect(emailModeText("log-only")).toContain("Held, not sent");
    expect(emailModeText("demo-inbox")).toContain("one test inbox");
    expect(emailModeText("live")).toContain("sent to the recipient shown");
    expect(emailModeText(undefined)).not.toMatch(/@/);
    for (const mode of ["log-only", "demo-inbox", "live"] as const) expect(emailModeText(mode)).not.toMatch(/@/);
  });

  it("has a short word for every kind", () => {
    expect(Object.values(EMAIL_KIND_LABELS)).toEqual(["claimed", "cancelled", "credential"]);
  });
});
