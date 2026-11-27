// The "Dates" select on shift lists and timesheets (DESIGN.md section 7, "The date window"; task B15). A filter the person
// turns on, never the default. It sends `from` and `to` as `YYYY-MM-DD`, both inclusive, to the list, its counts and its
// export. "Today" is the date on the person's own device, because shift dates carry no time zone (AGENTS.md rule 5).
// No React in this file.

import { isDate, localDate } from "./shift-time";

export const SHIFT_PRESETS = ["today", "week"] as const;
export const TIMESHEET_PRESETS = ["week", "last-week", "month", "last-month"] as const;
export type Preset = (typeof SHIFT_PRESETS)[number] | (typeof TIMESHEET_PRESETS)[number];

export const PRESET_LABELS: Record<Preset, string> = {
  today: "Today",
  week: "This week",
  "last-week": "Last week",
  month: "This month",
  "last-month": "Last month",
};

/** All dates is the default, a preset names itself in the address, a custom range keeps its two dates. */
export type WindowState = { mode: "all" } | { mode: "preset"; preset: Preset } | { mode: "custom"; from: string; to: string };

export const ALL_DATES: WindowState = { mode: "all" };

type Params = { get(name: string): string | null; entries(): IterableIterator<[string, string]> };

const key = (prefix: string, name: "dates" | "from" | "to" | "page") => `${prefix}.${name}`;

export const rangeError = (from: string, to: string): string | undefined => (from !== "" && to !== "" && from > to ? "To must be on or after From" : undefined);

/**
 * The window out of the address. `{prefix}.dates` is a preset the list allows. Otherwise `{prefix}.from` and `.to` make a
 * custom range, either of which may be missing. Anything malformed falls back to "All dates", and so does a range whose
 * From is after its To (the form never writes one).
 */
export function parseWindow(params: Pick<Params, "get">, prefix: string, presets: readonly Preset[]): WindowState {
  const dates = params.get(key(prefix, "dates"));
  const preset = presets.find((known) => known === dates);
  if (preset) return { mode: "preset", preset };
  const from = params.get(key(prefix, "from")) ?? "";
  const to = params.get(key(prefix, "to")) ?? "";
  const fromOk = isDate(from) ? from : "";
  const toOk = isDate(to) ? to : "";
  if (fromOk === "" && toOk === "") return ALL_DATES;
  if (rangeError(fromOk, toOk)) return ALL_DATES;
  return { mode: "custom", from: fromOk, to: toOk };
}

/**
 * The address after the window changes. Every other key stays. The list goes back to page 1 (DESIGN.md: "Changing the
 * window sets the page back to 1"). "All dates" leaves its keys out.
 */
export function windowHref(pathname: string, params: Pick<Params, "entries">, prefix: string, state: WindowState): string {
  const mine = [key(prefix, "dates"), key(prefix, "from"), key(prefix, "to"), key(prefix, "page")];
  const out = new URLSearchParams();
  for (const [name, value] of params.entries()) if (!mine.includes(name)) out.append(name, value);
  if (state.mode === "preset") out.set(key(prefix, "dates"), state.preset);
  if (state.mode === "custom") {
    if (state.from !== "") out.set(key(prefix, "from"), state.from);
    if (state.to !== "") out.set(key(prefix, "to"), state.to);
  }
  const text = out.toString();
  return text ? `${pathname}?${text}` : pathname;
}

const at = (year: number, month: number, day: number) => new Date(year, month, day);

/** A preset's two dates on the device's calendar. A week runs Monday to Sunday. */
export function presetRange(preset: Preset, now: Date): { from: string; to: string } {
  const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
  const sinceMonday = (now.getDay() + 6) % 7;
  switch (preset) {
    case "today":
      return { from: localDate(now), to: localDate(now) };
    case "week":
      return { from: localDate(at(year, month, day - sinceMonday)), to: localDate(at(year, month, day - sinceMonday + 6)) };
    case "last-week":
      return { from: localDate(at(year, month, day - sinceMonday - 7)), to: localDate(at(year, month, day - sinceMonday - 1)) };
    case "month":
      return { from: localDate(at(year, month, 1)), to: localDate(at(year, month + 1, 0)) };
    case "last-month":
      return { from: localDate(at(year, month - 1, 1)), to: localDate(at(year, month, 0)) };
  }
}

export type Resolved = { from?: string; to?: string };

/** The `from` and `to` the API takes. Worked out again on each refresh, so "Today" rolls over at midnight by itself. */
export function resolveWindow(state: WindowState, now: Date): Resolved {
  if (state.mode === "all") return {};
  if (state.mode === "preset") return presetRange(state.preset, now);
  return { ...(state.from !== "" ? { from: state.from } : {}), ...(state.to !== "" ? { to: state.to } : {}) };
}

/** The window's own words for the count: "dated 2026-11-23 to 2026-11-29", "dated 2026-11-26", "dated from ...", "dated through ...". Undefined for All dates. */
export function describeWindow({ from, to }: Resolved): string | undefined {
  if (from && to) return from === to ? `dated ${from}` : `dated ${from} to ${to}`;
  if (from) return `dated from ${from}`;
  if (to) return `dated through ${to}`;
  return undefined;
}
