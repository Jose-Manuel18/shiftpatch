// The "Dates" control of a shift list or a timesheet (DESIGN.md section 7, "The date window", task B15). It narrows a list
// to a window of facility-local dates. It is never the default: every list opens on "All dates". No React in this file.
//
// Dates are `YYYY-MM-DD` with no time zone (AGENTS.md rule 5). "Today" is the date on the person's own device, so a
// preset is worked out from the device's clock each time the list asks (the 15-second refresh included).

export type ShiftPreset = "today" | "week";
export type TimesheetPreset = "week" | "last-week" | "month" | "last-month";
export type Preset = ShiftPreset | TimesheetPreset;
export type WindowKind = "shifts" | "timesheets";

/** `""` is "All dates", `custom` shows the two date fields, the rest are presets. */
export type DatesChoice = "" | Preset | "custom";

export type DateWindow = { dates: DatesChoice; from: string; to: string };

export const ALL_DATES: DateWindow = { dates: "", from: "", to: "" };

export type WindowOption = { value: DatesChoice; label: string };

/** The options of the select, in order. Timesheets only hold shifts dated today or earlier, so payroll's windows are closed ones. */
export const WINDOW_OPTIONS: Record<WindowKind, WindowOption[]> = {
  shifts: [
    { value: "", label: "All dates" },
    { value: "today", label: "Today" },
    { value: "week", label: "This week" },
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

/** The dates a preset means on the day `today`. */
export function presetRange(preset: Preset, today: string): Required<DateRange> {
  const day = parse(today);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "week": {
      const monday = parse(mondayOf(today));
      return { from: toIso(monday), to: toIso(addDays(monday, 6)) };
    }
    case "last-week": {
      const monday = addDays(parse(mondayOf(today)), -7);
      return { from: toIso(monday), to: toIso(addDays(monday, 6)) };
    }
    case "month":
      return monthRange(day.getUTCFullYear(), day.getUTCMonth());
    case "last-month":
      return monthRange(day.getUTCFullYear(), day.getUTCMonth() - 1);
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
