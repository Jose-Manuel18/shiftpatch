import { describe, expect, it } from "vitest";
import { ALL_DATES, describeWindow, parseWindow, presetRange, rangeError, resolveWindow, SHIFT_PRESETS, TIMESHEET_PRESETS, windowHref } from "@/lib/client/date-window";
import { chunkIds, idsToAsk, parsePeople } from "@/lib/client/directory";
import { exportHref } from "@/lib/client/export-url";
import { emptyPostShift, fieldError, rememberPost, toPostPayload, validatePostShift } from "@/lib/client/post-shift";
import { defaultCancelReason, describeShift, formatLength, hasStarted, isDate, isTime, localDate, shiftSpan, weekday } from "@/lib/client/shift-time";

const params = (text: string) => new URLSearchParams(text);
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
    expect(formatLength(720)).toBe("12 h");
    expect(formatLength(450)).toBe("7 h 30 min");
    expect(formatLength(30)).toBe("30 min");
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

describe("date window", () => {
  // Friday 2026-11-27.
  const friday = at(2026, 11, 27);

  it("is today, this week (Monday to Sunday), last week, this month and last month on the device's calendar", () => {
    expect(presetRange("today", friday)).toEqual({ from: "2026-11-27", to: "2026-11-27" });
    expect(presetRange("week", friday)).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(presetRange("last-week", friday)).toEqual({ from: "2026-11-16", to: "2026-11-22" });
    expect(presetRange("month", friday)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(presetRange("last-month", friday)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
  });

  it("starts a Sunday's week on the Monday before", () => {
    expect(presetRange("week", at(2026, 11, 29))).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(presetRange("week", at(2026, 11, 23))).toEqual({ from: "2026-11-23", to: "2026-11-29" });
  });

  it("crosses a year", () => {
    const january = at(2027, 1, 2);
    expect(presetRange("last-month", january)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(presetRange("last-week", january)).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(presetRange("week", january)).toEqual({ from: "2026-12-28", to: "2027-01-03" });
  });

  it("ends February on its last day", () => {
    expect(presetRange("month", at(2028, 2, 10)).to).toBe("2028-02-29");
    expect(presetRange("month", at(2027, 2, 10)).to).toBe("2027-02-28");
  });

  it("works a preset out again each time, so Today rolls over", () => {
    const state = { mode: "preset", preset: "today" } as const;
    expect(resolveWindow(state, at(2026, 11, 27, 23, 59))).toEqual({ from: "2026-11-27", to: "2026-11-27" });
    expect(resolveWindow(state, at(2026, 11, 28, 0, 1))).toEqual({ from: "2026-11-28", to: "2026-11-28" });
  });

  it("sends nothing for All dates and only the ends a custom range has", () => {
    expect(resolveWindow(ALL_DATES, friday)).toEqual({});
    expect(resolveWindow({ mode: "custom", from: "2026-11-01", to: "" }, friday)).toEqual({ from: "2026-11-01" });
    expect(resolveWindow({ mode: "custom", from: "", to: "2026-11-30" }, friday)).toEqual({ to: "2026-11-30" });
  });

  it("names the window in the count", () => {
    expect(describeWindow({ from: "2026-11-23", to: "2026-11-29" })).toBe("dated 2026-11-23 to 2026-11-29");
    expect(describeWindow({ from: "2026-11-26", to: "2026-11-26" })).toBe("dated 2026-11-26");
    expect(describeWindow({ from: "2026-11-01" })).toBe("dated from 2026-11-01");
    expect(describeWindow({ to: "2026-11-30" })).toBe("dated through 2026-11-30");
    expect(describeWindow({})).toBeUndefined();
  });

  it("refuses a To before a From, and nothing else", () => {
    expect(rangeError("2026-11-10", "2026-11-09")).toBe("To must be on or after From");
    expect(rangeError("2026-11-10", "2026-11-10")).toBeUndefined();
    expect(rangeError("", "2026-11-10")).toBeUndefined();
    expect(rangeError("2026-11-10", "")).toBeUndefined();
  });

  it("reads a preset only if the list allows it", () => {
    expect(parseWindow(params("shifts.dates=today"), "shifts", SHIFT_PRESETS)).toEqual({ mode: "preset", preset: "today" });
    expect(parseWindow(params("shifts.dates=month"), "shifts", SHIFT_PRESETS)).toEqual(ALL_DATES);
    expect(parseWindow(params("times.dates=last-month"), "times", TIMESHEET_PRESETS)).toEqual({ mode: "preset", preset: "last-month" });
    expect(parseWindow(params("times.dates=today"), "times", TIMESHEET_PRESETS)).toEqual(ALL_DATES);
  });

  it("reads a custom range, with either end missing, and ignores what is not a date", () => {
    expect(parseWindow(params("shifts.from=2026-11-01&shifts.to=2026-11-30"), "shifts", SHIFT_PRESETS)).toEqual({ mode: "custom", from: "2026-11-01", to: "2026-11-30" });
    expect(parseWindow(params("shifts.from=2026-11-01"), "shifts", SHIFT_PRESETS)).toEqual({ mode: "custom", from: "2026-11-01", to: "" });
    expect(parseWindow(params("shifts.from=soon"), "shifts", SHIFT_PRESETS)).toEqual(ALL_DATES);
    expect(parseWindow(params("shifts.from=2026-11-10&shifts.to=2026-11-09"), "shifts", SHIFT_PRESETS)).toEqual(ALL_DATES);
    expect(parseWindow(params(""), "shifts", SHIFT_PRESETS)).toEqual(ALL_DATES);
  });

  it("lets a preset win over a leftover range", () => {
    expect(parseWindow(params("shifts.dates=week&shifts.from=2026-11-01"), "shifts", SHIFT_PRESETS)).toEqual({ mode: "preset", preset: "week" });
  });

  it("writes the window to the address, keeps other lists' keys, and sets the page back to 1", () => {
    const current = "shifts.status=open&shifts.page=3&shifts.dates=today&times.q=lopez&times.page=2";
    expect(windowHref("/agency", params(current), "shifts", { mode: "preset", preset: "week" })).toBe("/agency?shifts.status=open&times.q=lopez&times.page=2&shifts.dates=week");
    expect(windowHref("/agency", params(current), "shifts", ALL_DATES)).toBe("/agency?shifts.status=open&times.q=lopez&times.page=2");
    expect(windowHref("/agency", params("shifts.dates=today"), "shifts", { mode: "custom", from: "2026-11-01", to: "" })).toBe("/agency?shifts.from=2026-11-01");
    expect(windowHref("/agency", params("shifts.dates=today"), "shifts", ALL_DATES)).toBe("/agency");
  });

  it("agrees with localDate", () => {
    expect(localDate(at(2026, 1, 5))).toBe("2026-01-05");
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
