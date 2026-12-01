// The "Dates" control of a shift list or a timesheet (DESIGN.md section 7, "The date window", task B15). It narrows a list
// to a window of facility-local dates. It is never the default: every list opens on "All dates". No React in this file.
//
// Dates are `YYYY-MM-DD` with no time zone (AGENTS.md rule 5). "Today" is the date on the person's own device, so a
// preset is worked out from the device's clock each time the list asks (the 15-second refresh included).

export type ShiftPreset = "upcoming" | "today" | "tomorrow" | "week" | "next-week" | "month" | "next-month";
export type TimesheetPreset = "week" | "last-week" | "month" | "last-month";
export type RecordPreset = "today" | "yesterday" | "last-7" | "last-30" | "month" | "last-month";
export type Preset = ShiftPreset | TimesheetPreset | RecordPreset;
/**
 * `shifts` looks ahead (a shift's own date), `timesheets` looks back at closed weeks and months, and `records` is any list
 * of things that happened (cancellations, credentials, emails, the audit log), dated on the device's clock.
 */
export type WindowKind = "shifts" | "timesheets" | "records";

/** `""` is "All dates", `custom` shows the two date fields, the rest are presets. */
export type DatesChoice = "" | Preset | "custom";

export type DateWindow = { dates: DatesChoice; from: string; to: string };

export const ALL_DATES: DateWindow = { dates: "", from: "", to: "" };

export type WindowOption = { value: DatesChoice; label: string };

/** The options of the select, in order. Timesheets only hold shifts dated today or earlier, so payroll's windows are closed ones. */
export const WINDOW_OPTIONS: Record<WindowKind, WindowOption[]> = {
  shifts: [
    { value: "", label: "All dates" },
    // F20: today and every later date. Never the default, so the October 2026 seed shifts stay in view (rule 19).
    { value: "upcoming", label: "Upcoming" },
    { value: "today", label: "Today" },
    { value: "tomorrow", label: "Tomorrow" },
    { value: "week", label: "This week" },
    { value: "next-week", label: "Next week" },
    { value: "month", label: "This month" },
    { value: "next-month", label: "Next month" },
    { value: "custom", label: "Custom range" },
  ],
  timesheets: [
    { value: "", label: "All dates" },
    { value: "week", label: "This week" },
    { value: "last-week", label: "Last week" },
    { value: "month", label: "This month" },
    { value: "last-month", label: "Last month" },
    { value: "custom", label: "Custom range" },
  ],
  records: [
    { value: "", label: "All dates" },
    { value: "today", label: "Today" },
    { value: "yesterday", label: "Yesterday" },
    { value: "last-7", label: "Last 7 days" },
    { value: "last-30", label: "Last 30 days" },
    { value: "month", label: "This month" },
    { value: "last-month", label: "Last month" },
    { value: "custom", label: "Custom range" },
  ],
};

/** Both ends of a window, inclusive. Either may be missing: only `from` means "from that date on". */
export type DateRange = { from?: string; to?: string };

const FULL_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A date the list may ask for: four-digit year (1000 or later), a real calendar day. A date typed by hand passes
 * through years like `0002` on the way to `2027`, and those must never be sent.
 */
export function isFullDate(value: string): boolean {
  if (!FULL_DATE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1000) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");
const toIso = (date: Date) => `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

/** The device's own calendar day, as `YYYY-MM-DD`. */
export const localToday = (now: Date = new Date()): string => `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

const parse = (iso: string) => {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

/** The Monday of the week that holds `iso`. A week runs Monday to Sunday. */
export function mondayOf(iso: string): string {
  const date = parse(iso);
  const sinceMonday = (date.getUTCDay() + 6) % 7;
  return toIso(addDays(date, -sinceMonday));
}

/** The dates a preset means on the day `today`. Only "Upcoming" is open at one end: from today on. */
export function presetRange(preset: Preset, today: string): DateRange {
  const day = parse(today);
  switch (preset) {
    case "upcoming":
      return { from: today };
    case "today":
      return { from: today, to: today };
    case "tomorrow": {
      const next = toIso(addDays(day, 1));
      return { from: next, to: next };
    }
    case "yesterday": {
      const before = toIso(addDays(day, -1));
      return { from: before, to: before };
    }
    case "last-7":
      return { from: toIso(addDays(day, -6)), to: today };
    case "last-30":
      return { from: toIso(addDays(day, -29)), to: today };
    case "week": {
      const monday = parse(mondayOf(today));
      return { from: toIso(monday), to: toIso(addDays(monday, 6)) };
    }
    case "last-week":
    case "next-week": {
      const monday = addDays(parse(mondayOf(today)), preset === "last-week" ? -7 : 7);
      return { from: toIso(monday), to: toIso(addDays(monday, 6)) };
    }
    case "month":
      return monthRange(day.getUTCFullYear(), day.getUTCMonth());
    case "last-month":
      return monthRange(day.getUTCFullYear(), day.getUTCMonth() - 1);
    case "next-month":
      return monthRange(day.getUTCFullYear(), day.getUTCMonth() + 1);
  }
}

function monthRange(year: number, month: number): Required<DateRange> {
  // Day 0 of the next month is the last day of this one. Date.UTC folds a month of -1 into December of the year before.
  return { from: toIso(new Date(Date.UTC(year, month, 1))), to: toIso(new Date(Date.UTC(year, month + 1, 0))) };
}

const isPreset = (kind: WindowKind, value: string): value is Preset => WINDOW_OPTIONS[kind].some((option) => option.value === value && value !== "" && value !== "custom");

type Params = { get(name: string): string | null; entries(): IterableIterator<[string, string]> };
const key = (prefix: string, name: string) => `${prefix}.${name}`;

/**
 * The window out of the address. `{list}.dates` holds a preset. A custom range is `{list}.from` and `{list}.to`, either
 * of which may be missing, or `{list}.dates=custom` when the person has chosen it and filled neither yet. A preset that
 * this list does not offer, and a date that is not a full date, are ignored.
 */
export function parseDateWindow(params: Pick<Params, "get">, prefix: string, kind: WindowKind): DateWindow {
  const from = params.get(key(prefix, "from")) ?? "";
  const to = params.get(key(prefix, "to")) ?? "";
  const fromOk = isFullDate(from) ? from : "";
  const toOk = isFullDate(to) ? to : "";
  if (fromOk || toOk) return { dates: "custom", from: fromOk, to: toOk };

  const dates = params.get(key(prefix, "dates")) ?? "";
  if (dates === "custom") return { dates: "custom", from: "", to: "" };
  if (isPreset(kind, dates)) return { dates, from: "", to: "" };
  return ALL_DATES;
}

/** The address after the window changes. Other keys stay. The list goes back to page 1. */
export function dateWindowHref(pathname: string, params: Pick<Params, "entries">, prefix: string, next: DateWindow): string {
  const mine = [key(prefix, "dates"), key(prefix, "from"), key(prefix, "to"), key(prefix, "page")];
  const out = new URLSearchParams();
  for (const [name, value] of params.entries()) if (!mine.includes(name)) out.append(name, value);

  if (next.dates === "custom") {
    if (next.from || next.to) {
      if (next.from) out.set(key(prefix, "from"), next.from);
      if (next.to) out.set(key(prefix, "to"), next.to);
    } else out.set(key(prefix, "dates"), "custom");
  } else if (next.dates !== "") out.set(key(prefix, "dates"), next.dates);

  const text = out.toString();
  return text ? `${pathname}?${text}` : pathname;
}

/** The dates a window means right now. A preset is worked out from `today`, so "Today" rolls over at midnight. */
export function resolveWindow(window: DateWindow, today: string): DateRange {
  if (window.dates === "") return {};
  if (window.dates === "custom") {
    const range: DateRange = {};
    if (window.from) range.from = window.from;
    if (window.to) range.to = window.to;
    return range;
  }
  return presetRange(window.dates, today);
}

/** `from` and `to`, only the ones set, for the API. With none, the answer is exactly what the list gave before. */
export function windowQuery(window: DateWindow, today: string): Record<string, string> {
  const range = resolveWindow(window, today);
  const query: Record<string, string> = {};
  if (range.from) query.from = range.from;
  if (range.to) query.to = range.to;
  return query;
}

export const hasWindow = (range: DateRange) => Boolean(range.from || range.to);

/**
 * How the count names the window, so the exact dates are always in print: "dated 2026-11-23 to 2026-11-29",
 * "dated 2026-11-26", "dated from 2026-11-01", "dated through 2026-11-30". Each date is its own part so the screen can set it in mono.
 */
export function windowParts(range: DateRange): (string | { date: string })[] | undefined {
  const { from, to } = range;
  if (from && to) return from === to ? ["dated ", { date: from }] : ["dated ", { date: from }, " to ", { date: to }];
  if (from) return ["dated from ", { date: from }];
  if (to) return ["dated through ", { date: to }];
  return undefined;
}

/** The same words as plain text, for "No open shifts dated 2026-11-26." */
export function windowText(range: DateRange): string | undefined {
  return windowParts(range)?.map((part) => (typeof part === "string" ? part : part.date)).join("");
}

/** The field error under "To" when the range runs backwards. Nothing is sent while it shows. */
export function rangeError(from: string, to: string): string | undefined {
  return from && to && isFullDate(from) && isFullDate(to) && from > to ? "To must be on or after From" : undefined;
}

/** What a typed value in a custom date field does: nothing yet (half a date), clear the end, or set it. */
export function fieldAction(value: string): "wait" | "clear" | "set" {
  if (value === "") return "clear";
  return isFullDate(value) ? "set" : "wait";
}

// ---------- The calendar of the date picker ----------

/** `iso` moved by whole days. */
export const shiftDays = (iso: string, days: number): string => toIso(addDays(parse(iso), days));

/** A month on the calendar: `year`, and `month` from 0 (January) to 11. */
export type Month = { year: number; month: number };

export const monthOf = (iso: string): Month => {
  const date = parse(iso);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
};

/** The month `by` months after (or before) `at`. */
export function shiftMonth(at: Month, by: number): Month {
  const date = new Date(Date.UTC(at.year, at.month + by, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
}

/** The first day of a month, and the same day number in another month, clamped to that month's length. */
export const firstOf = (at: Month): string => toIso(new Date(Date.UTC(at.year, at.month, 1)));
export function sameDayIn(iso: string, at: Month): string {
  const day = parse(iso).getUTCDate();
  const last = new Date(Date.UTC(at.year, at.month + 1, 0)).getUTCDate();
  return toIso(new Date(Date.UTC(at.year, at.month, Math.min(day, last))));
}

/**
 * The weeks a month shows, Monday to Sunday, each day as `YYYY-MM-DD`. Days of the months around it fill the first and
 * last week, and the grid is always six weeks, so the picker never changes height from one month to the next.
 */
export function monthGrid(at: Month): string[][] {
  const start = parse(mondayOf(firstOf(at)));
  const weeks: string[][] = [];
  for (let week = 0; week < 6; week++) weeks.push(Array.from({ length: 7 }, (_, day) => toIso(addDays(start, week * 7 + day))));
  return weeks;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const MONTH_NAMES: readonly string[] = MONTHS;
const SHORT_MONTHS = MONTHS.map((name) => name.slice(0, 3));
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "Thursday, December 3, 2026", the name a screen reader gives a day of the calendar. */
export function longDate(iso: string): string {
  const date = parse(iso);
  return `${WEEKDAYS[(date.getUTCDay() + 6) % 7]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

/** "Dec 3, 2026", or "Dec 3" when the year goes without saying. */
function shortDate(iso: string, withYear = true): string {
  const date = parse(iso);
  const text = `${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
  return withYear ? `${text}, ${date.getUTCFullYear()}` : text;
}

/** A range in short words: "Nov 23 – 29, 2026", "Nov 23 – Dec 6, 2026", "Dec 28, 2026 – Jan 3, 2027", "Dec 3, 2026". */
export function rangeLabel(range: DateRange): string | undefined {
  const { from, to } = range;
  if (from && to) {
    if (from === to) return shortDate(from);
    const [a, b] = [parse(from), parse(to)];
    if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${shortDate(from)} – ${shortDate(to)}`;
    if (a.getUTCMonth() === b.getUTCMonth()) return `${shortDate(from, false)} – ${b.getUTCDate()}, ${b.getUTCFullYear()}`;
    return `${shortDate(from, false)} – ${shortDate(to)}`;
  }
  if (from) return `From ${shortDate(from)}`;
  if (to) return `Through ${shortDate(to)}`;
  return undefined;
}

/** What the picker's button says: the preset's name, the custom dates in short words, or "All dates". */
export function windowLabel(window: DateWindow, kind: WindowKind): string {
  if (window.dates === "custom") return rangeLabel({ from: window.from || undefined, to: window.to || undefined }) ?? "Custom range";
  return WINDOW_OPTIONS[kind].find((option) => option.value === window.dates)?.label ?? "All dates";
}

/** The device's own time zone, sent with a window on lists of things that happened (`records`). */
export function deviceZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The query of a `records` list: the window, and with it the device's time zone, because those rows carry a moment, not a
 * facility date, and "Nov 30" means Nov 30 on the clock the list prints its times on. Nothing at all with no window.
 */
export function recordsQuery(window: DateWindow, today: string, zone: string | undefined = deviceZone()): Record<string, string> {
  const query = windowQuery(window, today);
  if ((query.from || query.to) && zone) query.tz = zone;
  return query;
}
