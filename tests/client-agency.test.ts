import { describe, expect, it } from "vitest";
import { chunkIds, idsToAsk, parsePeople } from "@/lib/client/directory";
import { exportHref } from "@/lib/client/export-url";
import { emptyPostShift, fieldError, rememberPost, toPostPayload, validatePostShift } from "@/lib/client/post-shift";
import { defaultCancelReason, describeShift, showLateAdvanceHint, formatShiftLength, hasStarted, isDate, isTime, shiftSpan, weekday } from "@/lib/client/shift-time";

/** A device date and time: year, month (1 to 12), day, hour, minute. */
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);

describe("shift time", () => {
  it("lasts the difference, and a night shift ends the next day", () => {
    expect(shiftSpan("07:00", "19:00")).toEqual({ minutes: 720, endsNextDay: false });
    expect(shiftSpan("19:00", "07:00")).toEqual({ minutes: 720, endsNextDay: true });
  });

  it("treats equal times as a 24-hour shift (AGENTS.md rule 20)", () => {
    expect(shiftSpan("08:00", "08:00")).toEqual({ minutes: 1440, endsNextDay: true });
  });

  it("keeps touching shifts and half hours exact", () => {
    expect(shiftSpan("07:00", "07:30").minutes).toBe(30);
    expect(formatShiftLength(720)).toBe("12 h");
    expect(formatShiftLength(450)).toBe("7 h 30 min");
    expect(formatShiftLength(30)).toBe("30 min");
  });

  it("reads the shift back in words", () => {
    expect(describeShift("07:00", "19:00")).toBe("07:00 to 19:00 is 12 hours");
    expect(describeShift("19:00", "07:00")).toBe("19:00 to 07:00 ends the next day, 12 hours");
    expect(describeShift("08:00", "08:00")).toBe("08:00 to 08:00 ends the next day, 24 hours");
    expect(describeShift("07:00", "08:00")).toBe("07:00 to 08:00 is 1 hour");
    expect(describeShift("07:00", "14:30")).toBe("07:00 to 14:30 is 7 hours 30 minutes");
  });

  it("says nothing until both times are real", () => {
    expect(describeShift("7:00", "19:00")).toBe("");
    expect(describeShift("07:00", "24:00")).toBe("");
    expect(describeShift("", "")).toBe("");
  });

  it("accepts 24-hour times only", () => {
    expect(isTime("00:00")).toBe(true);
    expect(isTime("23:59")).toBe(true);
    expect(isTime("24:00")).toBe(false);
    expect(isTime("07:60")).toBe(false);
    expect(isTime("7:00")).toBe(false);
    expect(isTime("07:00 PM")).toBe(false);
  });

  it("accepts any real calendar date, past ones included (AGENTS.md rule 19)", () => {
    expect(isDate("2026-10-05")).toBe(true);
    expect(isDate("2000-02-29")).toBe(true);
    expect(isDate("2026-02-30")).toBe(false);
    expect(isDate("2026-1-5")).toBe(false);
    expect(isDate("")).toBe(false);
  });

  it("names the weekday of a plain calendar day", () => {
    expect(weekday("2026-10-05")).toBe("Mon");
    expect(weekday("2026-10-03")).toBe("Sat");
    expect(weekday("nope")).toBe("");
  });

  it("knows when a shift has started on the device clock", () => {
    const shift = { date: "2026-11-26", startTime: "19:00" };
    expect(hasStarted(shift, at(2026, 11, 26, 18, 59))).toBe(false);
    expect(hasStarted(shift, at(2026, 11, 26, 19, 0))).toBe(true);
    expect(hasStarted(shift, at(2026, 11, 27, 0, 0))).toBe(true);
    expect(hasStarted(shift, at(2026, 11, 25, 23, 59))).toBe(false);
  });

  it("presets the cancel reason: no-show once started, advance before", () => {
    const shift = { date: "2026-11-26", startTime: "19:00" };
    expect(defaultCancelReason(shift, at(2026, 11, 26, 20))).toBe("no-show");
    expect(defaultCancelReason(shift, at(2026, 11, 26, 8))).toBe("advance");
    expect(defaultCancelReason({ date: "2026-10-03", startTime: "07:00" }, at(2026, 11, 27))).toBe("no-show");
  });

  it("hints only when advance is picked on a shift that has started", () => {
    const shift = { date: "2026-11-26", startTime: "19:00" };
    expect(showLateAdvanceHint(shift, "advance", at(2026, 11, 26, 20))).toBe(true);
    expect(showLateAdvanceHint(shift, "advance", at(2026, 11, 26, 19))).toBe(true);
    expect(showLateAdvanceHint(shift, "advance", at(2026, 11, 26, 8))).toBe(false);
    expect(showLateAdvanceHint(shift, "no-show", at(2026, 11, 26, 20))).toBe(false);
    expect(showLateAdvanceHint(shift, "advance", undefined)).toBe(false);
  });

  it("never hints for a nurse, whose reason is preset", () => {
    const shift = { date: "2026-11-26", startTime: "19:00" };
    expect(showLateAdvanceHint(shift, "advance", at(2026, 11, 26, 20), "advance")).toBe(false);
    expect(showLateAdvanceHint(shift, "no-show", at(2026, 11, 26, 20), "advance")).toBe(false);
  });
});

describe("post a shift", () => {
  it("opens as the usual day shift with no date", () => {
    expect(emptyPostShift).toEqual({ role: "RN", date: "", startTime: "07:00", endTime: "19:00" });
  });

  it("needs a role, a date and two 24-hour times", () => {
    expect(validatePostShift({ role: "", date: "", startTime: "", endTime: "" })).toEqual({
      role: "Enter a role, like RN.",
      date: "Pick a date.",
      startTime: "Use 24-hour time, like 07:00.",
      endTime: "Use 24-hour time, like 07:00.",
    });
    expect(validatePostShift({ role: "RN", date: "2026-10-05", startTime: "07:00", endTime: "19:00" })).toEqual({});
  });

  it("does not turn the spec's allowed shifts into errors (rules 19, 20, 22, 40)", () => {
    const allowed = [
      { role: "RN", date: "2026-10-02", startTime: "19:00", endTime: "07:00" },
      { role: "RN", date: "2020-01-01", startTime: "08:00", endTime: "08:00" },
      { role: "Float Pool", date: "2026-10-03", startTime: "07:00", endTime: "07:00" },
      { role: "x".repeat(40), date: "2026-10-03", startTime: "07:00", endTime: "19:00" },
    ];
    for (const values of allowed) expect(validatePostShift(values)).toEqual({});
  });

  it("checks one field when it is left", () => {
    expect(fieldError("endTime", "25:00")).toBe("Use 24-hour time, like 07:00.");
    expect(fieldError("startTime", " 07:00 ")).toBeUndefined();
    expect(fieldError("role", "   ")).toBe("Enter a role, like RN.");
  });

  it("sends the four fields trimmed and never an agency", () => {
    expect(toPostPayload({ role: " RN ", date: "2026-10-05", startTime: "07:00 ", endTime: "19:00" })).toEqual({
      role: "RN",
      date: "2026-10-05",
      startTime: "07:00",
      endTime: "19:00",
    });
    expect(Object.keys(toPostPayload(emptyPostShift)).sort()).toEqual(["date", "endTime", "role", "startTime"]);
  });

  it("remembers the role and times and clears the date", () => {
    expect(rememberPost({ role: "LPN", date: "2026-10-05", startTime: "19:00", endTime: "07:00" })).toEqual({ role: "LPN", date: "", startTime: "19:00", endTime: "07:00" });
  });
});

describe("export link", () => {
  it("carries the search, the sort and the window, and no paging", () => {
    expect(exportHref("/api/timesheets/export", { q: " lopez ", sort: "-date", from: "2026-11-23", to: "2026-11-29" })).toBe(
      "/api/timesheets/export?q=lopez&sort=-date&from=2026-11-23&to=2026-11-29",
    );
  });

  it("leaves out what is not set", () => {
    expect(exportHref("/api/timesheets/export", {})).toBe("/api/timesheets/export");
    expect(exportHref("/api/timesheets/export", { q: "  ", sort: "", from: undefined })).toBe("/api/timesheets/export");
  });

  it("escapes what the person typed", () => {
    expect(exportHref("/api/timesheets/export", { q: "a&b=c" })).toBe("/api/timesheets/export?q=a%26b%3Dc");
  });
});

describe("names", () => {
  it("reads the people out of a directory answer and drops anything else", () => {
    expect(parsePeople({ people: [{ id: "nurse-1", name: "Maria Lopez", role: "nurse" }, { id: 3 }, null, "x"] })).toEqual([{ id: "nurse-1", name: "Maria Lopez", role: "nurse" }]);
    expect(parsePeople(null)).toEqual([]);
    expect(parsePeople({ people: "no" })).toEqual([]);
  });

  it("asks for each unknown id once, and never again for one the server left out", () => {
    const known = new Map([["nurse-1", "Maria Lopez"]]);
    const asked = new Set(["admin-1"]);
    expect(idsToAsk(["nurse-1", "nurse-2", "nurse-2", null, undefined, "admin-1", "nurse-3"], known, asked)).toEqual(["nurse-2", "nurse-3"]);
  });

  it("splits a long page into requests of 100", () => {
    const ids = Array.from({ length: 250 }, (_, index) => `nurse-${index}`);
    expect(chunkIds(ids).map((chunk) => chunk.length)).toEqual([100, 100, 50]);
    expect(chunkIds([])).toEqual([]);
  });
});
