import { describe, expect, it } from "vitest";
import {
  ALL_DATES,
  dateWindowHref,
  fieldAction,
  isFullDate,
  localToday,
  mondayOf,
  parseDateWindow,
  presetRange,
  rangeError,
  resolveWindow,
  windowQuery,
  windowText,
  type DateWindow,
} from "@/lib/client/date-window";

const params = (text: string) => new URLSearchParams(text);
const parse = (text: string, kind: "shifts" | "timesheets" = "shifts") => parseDateWindow(params(text), "open", kind);

describe("full dates", () => {
  it("wants four digits of year, 1000 or later, and a real day", () => {
    expect(isFullDate("2026-11-26")).toBe(true);
    expect(isFullDate("0002-11-26")).toBe(false);
    expect(isFullDate("0999-01-01")).toBe(false);
    expect(isFullDate("2026-02-30")).toBe(false);
    expect(isFullDate("2026-1-5")).toBe(false);
    expect(isFullDate("")).toBe(false);
  });

  it("reads the device's own calendar day", () => {
    expect(localToday(new Date(2026, 10, 26, 23, 59))).toBe("2026-11-26");
    expect(localToday(new Date(2027, 0, 1, 0, 0))).toBe("2027-01-01");
  });
});

describe("presets", () => {
  it("today is one day, both ends in", () => {
    expect(presetRange("today", "2026-11-26")).toEqual({ from: "2026-11-26", to: "2026-11-26" });
  });

  it("a week runs Monday to Sunday", () => {
    // 2026-11-26 is a Thursday.
    expect(mondayOf("2026-11-26")).toBe("2026-11-23");
    expect(presetRange("week", "2026-11-26")).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    // Sunday belongs to the week that began the Monday before. Monday starts a new one.
    expect(presetRange("week", "2026-11-29")).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(presetRange("week", "2026-11-30")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
  });

  it("last week is the closed week before this one, across a month and a year", () => {
    expect(presetRange("last-week", "2026-11-26")).toEqual({ from: "2026-11-16", to: "2026-11-22" });
    expect(presetRange("last-week", "2027-01-05")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
  });

  it("this month and last month, with short months, leap years and January", () => {
    expect(presetRange("month", "2026-11-26")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(presetRange("last-month", "2026-11-26")).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(presetRange("last-month", "2027-01-15")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(presetRange("last-month", "2028-03-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(presetRange("last-month", "2027-03-10")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
  });
});

describe("the window in the address", () => {
  it("opens on every date, and ignores what it does not know", () => {
    expect(parse("")).toEqual(ALL_DATES);
    expect(parse("open.dates=yesterday")).toEqual(ALL_DATES);
    // Shift lists offer today and week, not last month. Timesheets offer last month, not today.
    expect(parse("open.dates=last-month")).toEqual(ALL_DATES);
    expect(parse("open.dates=today", "timesheets")).toEqual(ALL_DATES);
  });

  it("reads a preset the list offers", () => {
    expect(parse("open.dates=today")).toEqual({ dates: "today", from: "", to: "" });
    expect(parse("open.dates=last-month", "timesheets")).toEqual({ dates: "last-month", from: "", to: "" });
  });

  it("reads a custom range, with either end alone, and drops a date that is not a full date", () => {
    expect(parse("open.from=2026-10-01&open.to=2026-10-03")).toEqual({ dates: "custom", from: "2026-10-01", to: "2026-10-03" });
    expect(parse("open.from=2026-10-01")).toEqual({ dates: "custom", from: "2026-10-01", to: "" });
    expect(parse("open.to=2026-10-03")).toEqual({ dates: "custom", from: "", to: "2026-10-03" });
    expect(parse("open.from=0002-10-01&open.to=2026-10-03")).toEqual({ dates: "custom", from: "", to: "2026-10-03" });
    expect(parse("open.from=junk")).toEqual(ALL_DATES);
    // Chosen, but nothing filled in yet.
    expect(parse("open.dates=custom")).toEqual({ dates: "custom", from: "", to: "" });
  });

  it("writes only what differs from All dates, keeps other keys and goes back to page 1", () => {
    const go = (text: string, next: DateWindow) => dateWindowHref("/nurse", params(text), "open", next);
    expect(go("open.q=icu&open.page=4&mine.page=2", { dates: "today", from: "", to: "" })).toBe("/nurse?open.q=icu&mine.page=2&open.dates=today");
    expect(go("open.dates=today&open.page=3", ALL_DATES)).toBe("/nurse");
    expect(go("open.dates=today", { dates: "custom", from: "", to: "" })).toBe("/nurse?open.dates=custom");
    expect(go("", { dates: "custom", from: "2026-10-01", to: "2026-10-03" })).toBe("/nurse?open.from=2026-10-01&open.to=2026-10-03");
    // A custom range replaces a preset, so the two never sit together.
    expect(go("open.dates=week", { dates: "custom", from: "2026-10-01", to: "" })).toBe("/nurse?open.from=2026-10-01");
  });
});

describe("what the window sends", () => {
  const today = "2026-11-26";
  it("sends nothing for All dates, so the list answers as before", () => {
    expect(windowQuery(ALL_DATES, today)).toEqual({});
    expect(windowQuery({ dates: "custom", from: "", to: "" }, today)).toEqual({});
  });

  it("works a preset out from today each time it is asked", () => {
    const week: DateWindow = { dates: "week", from: "", to: "" };
    expect(windowQuery(week, "2026-11-26")).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(windowQuery(week, "2026-11-30")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
  });

  it("sends only the end that is set", () => {
    expect(windowQuery({ dates: "custom", from: "2026-11-01", to: "" }, today)).toEqual({ from: "2026-11-01" });
    expect(windowQuery({ dates: "custom", from: "", to: "2026-11-30" }, today)).toEqual({ to: "2026-11-30" });
  });
});

describe("how the count names the window", () => {
  it("prints the exact dates", () => {
    expect(windowText(resolveWindow({ dates: "week", from: "", to: "" }, "2026-11-26"))).toBe("dated 2026-11-23 to 2026-11-29");
    expect(windowText(resolveWindow({ dates: "today", from: "", to: "" }, "2026-11-26"))).toBe("dated 2026-11-26");
    expect(windowText({ from: "2026-11-01" })).toBe("dated from 2026-11-01");
    expect(windowText({ to: "2026-11-30" })).toBe("dated through 2026-11-30");
    expect(windowText({})).toBeUndefined();
  });
});

describe("the custom fields", () => {
  it("flags a range that runs backwards, and only then", () => {
    expect(rangeError("2026-11-05", "2026-11-01")).toBe("To must be on or after From");
    expect(rangeError("2026-11-01", "2026-11-01")).toBeUndefined();
    expect(rangeError("2026-11-01", "")).toBeUndefined();
    expect(rangeError("", "2026-11-01")).toBeUndefined();
  });

  it("waits while a date is half typed, clears an emptied field, and sets a full one", () => {
    expect(fieldAction("")).toBe("clear");
    expect(fieldAction("0002-11-26")).toBe("wait");
    expect(fieldAction("2027-01-01")).toBe("set");
  });
});
