import { and, gte, lt, lte, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { z } from "zod";

/** The first day Postgres and `Date` agree on. It keeps `0000-01-01` and the like out of a query. */
const FIRST_DAY = "0001-01-01";

/** `new Date` rolls 2026-02-30 over to March and throws on month 13, so a real day is one that comes back out unchanged. */
const isRealDay = (value: string) => {
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
};

const dateParam = z
  .string()
  .trim()
  .optional()
  .transform((value, ctx): string | undefined => {
    if (!value) return undefined; // an empty value means "no limit on this side"
    // A real calendar day: the text must survive a round trip through Date, so 2026-02-30 is refused, not rolled to March.
    const real = /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= FIRST_DAY && isRealDay(value);
    if (real) return value;
    ctx.addIssue({ code: "custom", message: "must be a date like 2026-11-26" });
    return z.NEVER;
  });

/** The query string of a date window: `from` and `to`, `YYYY-MM-DD`, both inclusive, either may be left out. */
export const dateWindowFields = { from: dateParam, to: dateParam };

export type DateWindow = { from?: string; to?: string };

/**
 * An object schema for a list's query string, with the date window added to its own fields. A `from` after
 * `to` is a 400, so a mixed-up range never silently returns nothing.
 */
export const withDateWindow = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object({ ...shape, ...dateWindowFields }).refine(
    (query) => {
      const { from, to } = query as DateWindow;
      return !from || !to || from <= to;
    },
    {
      path: ["from"],
      message: "must not be after to",
    },
  );

/** The WHERE condition for a window on a `date` column. `undefined` (no window) adds nothing. A plain range, so a btree index on the date serves it. */
export const inWindow = (column: AnyColumn, window: DateWindow): SQL | undefined =>
  and(window.from ? gte(column, window.from) : undefined, window.to ? lte(column, window.to) : undefined);

/** The zone a day is read in when `tz` is left out. */
export const DEFAULT_TZ = "UTC";

const tzParam = z
  .string()
  .trim()
  .optional()
  .transform((value, ctx): string | undefined => {
    if (!value) return undefined; // an empty value means the default zone
    // A short IANA-like name only (letters, digits, `_`, `+`, `-`, `/`), then the runtime must know it.
    let known = /^[A-Za-z0-9_+\-/]{1,64}$/.test(value);
    if (known) {
      try {
        new Intl.DateTimeFormat("en", { timeZone: value });
      } catch {
        known = false;
      }
    }
    if (known) return value;
    ctx.addIssue({ code: "custom", message: "must be a time zone name like America/Santo_Domingo" });
    return z.NEVER;
  });

/** The query string of a window on a moment (a `timestamptz`): `from` and `to` as above, read as days on the clock of `tz`. */
export const instantWindowFields = { ...dateWindowFields, tz: tzParam };

export type InstantWindow = DateWindow & { tz?: string };

/** Like `withDateWindow`, for lists of moments: adds `from`, `to` and `tz`. A `from` after `to` is a 400. */
export const withInstantWindow = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object({ ...shape, ...instantWindowFields }).refine(
    (query) => {
      const { from, to } = query as DateWindow;
      return !from || !to || from <= to;
    },
    { path: ["from"], message: "must not be after to" },
  );

/**
 * The WHERE condition for a window on a `timestamptz` column: from the start of `from` through the end of `to`, both days
 * on the clock of `tz` (default UTC). A plain range, so a btree index on the column serves it. No window adds nothing.
 */
export const inInstantWindow = (column: AnyColumn, window: InstantWindow): SQL | undefined => {
  const tz = window.tz ?? DEFAULT_TZ;
  return and(
    window.from ? gte(column, sql`(${window.from}::date)::timestamp at time zone ${tz}`) : undefined,
    window.to ? lt(column, sql`((${window.to}::date + 1)::timestamp at time zone ${tz})`) : undefined,
  );
};
