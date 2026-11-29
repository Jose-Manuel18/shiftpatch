// What a screen needs to know about a shift's date and times, with no React in it. Times are 24-hour and facility-local:
// nothing here converts a time zone (AGENTS.md rules 5 and 20). A shift whose end is before its start ends the next day,
// and equal times mean a 24-hour shift.

import type { CancelReason } from "./types";

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isTime = (value: string): boolean => TIME_PATTERN.test(value);

/** `YYYY-MM-DD` that is a real calendar day. Past dates are allowed on purpose (AGENTS.md rule 19). */
export function isDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export type ShiftSpan = { minutes: number; endsNextDay: boolean };

/** How long a shift lasts. End before start, or equal, means it ends the next day (19:00 to 07:00 is 12 h, 08:00 to 08:00 is 24 h). */
export function shiftSpan(startTime: string, endTime: string): ShiftSpan {
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  if (end > start) return { minutes: end - start, endsNextDay: false };
  return { minutes: end + 24 * 60 - start, endsNextDay: true };
}

/** A shift's length next to its times (lists, the shift page): "12 h", "7 h 30 min". Not the timesheet's hours (`formatTimesheetHours`). */
export function formatShiftLength(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest === 0) return `${hours} h`;
  return hours === 0 ? `${rest} min` : `${hours} h ${rest} min`;
}

function longLength(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const h = `${hours} ${hours === 1 ? "hour" : "hours"}`;
  if (rest === 0) return h;
  const m = `${rest} ${rest === 1 ? "minute" : "minutes"}`;
  return hours === 0 ? m : `${h} ${m}`;
}

/** The live line under the post form: "07:00 to 19:00 is 12 hours", "19:00 to 07:00 ends the next day, 12 hours". Empty until both times are valid. */
export function describeShift(startTime: string, endTime: string): string {
  if (!isTime(startTime) || !isTime(endTime)) return "";
  const { minutes, endsNextDay } = shiftSpan(startTime, endTime);
  return endsNextDay ? `${startTime} to ${endTime} ends the next day, ${longLength(minutes)}` : `${startTime} to ${endTime} is ${longLength(minutes)}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** "Mon" for `2026-10-05`. The date is read as a plain calendar day, so no time zone can move it. */
export function weekday(date: string): string {
  if (!isDate(date)) return "";
  const [year, month, day] = date.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

const two = (value: number) => String(value).padStart(2, "0");

/** `YYYY-MM-DD` of a Date in its own (device) calendar. Shift dates are facility-local, so "today" is the person's own date (AGENTS.md rule 5). */
export const localDate = (now: Date): string => `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;

/** `HH:MM:SS` of a Date on the device clock. */
export const localTime = (now: Date): string => `${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;

/** Whether the shift's start is at or before `now` on the device clock. A start time is a plain `HH:MM` on a plain date. */
export function hasStarted(shift: { date: string; startTime: string }, now: Date): boolean {
  const today = localDate(now);
  if (shift.date !== today) return shift.date < today;
  return shift.startTime <= `${two(now.getHours())}:${two(now.getMinutes())}`;
}

export const CANCEL_REASONS: readonly CancelReason[] = ["no-show", "advance"];

/** DESIGN.md "The cancel pair", for an agency and the admin: `no-show` when the shift has started, `advance` when it has not. */
export const defaultCancelReason = (shift: { date: string; startTime: string }, now: Date): CancelReason => (hasStarted(shift, now) ? "no-show" : "advance");

/**
 * DESIGN.md "The cancel pair": `advance` on a shift that has started is allowed (AGENTS.md rule 29), but easy to pick by mistake,
 * so the pair says so. Only a hint: it never blocks the cancel or changes the reason sent. A nurse never gets it (task F15):
 * her reason is `advance` from the start (`preset`), so the line would sit under every started shift she holds.
 */
export const LATE_ADVANCE_HINT = "Shift started. Pick advance only if notice came before the start.";

export const showLateAdvanceHint = (
  shift: { date: string; startTime: string },
  reason: CancelReason,
  now: Date | undefined,
  preset?: CancelReason,
): boolean => preset === undefined && reason === "advance" && now !== undefined && hasStarted(shift, now);

/**
 * The Hours column of a timesheet: the decimal number the API and the CSV export carry, so the screen can be compared with the
 * file a payroll person opens. "12 h", "7.5 h", "3.33 h" (a length with more decimals is cut at two).
 */
export const formatTimesheetHours = (hours: number): string => `${Number(hours.toFixed(2))} h`;

/** `2026-11-26 09:00` on the viewer's clock. An instant that cannot be read is printed as it came. */
export function formatInstant(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** `2026-11-26 14:07:12` on the viewer's clock. Anything that is not a date is printed as it came. */
export function formatStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${formatInstant(iso)}:${two(date.getSeconds())}`;
}
