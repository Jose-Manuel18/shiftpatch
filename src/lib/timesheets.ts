import { alias } from "drizzle-orm/pg-core";
import { and, count, eq, lte, sql, type SQL } from "drizzle-orm";
import { db } from "@/db/client";
import { shifts, users } from "@/db/schema";
import { today } from "./credentials";
import { z } from "zod";
import type { SessionUser } from "./auth";
import { inWindow, withDateWindow, type DateWindow } from "./date-window";
import { orderFor, pageQuery, searchQuery, sortQuery, type Sort } from "./http";
import { search } from "./search";

export const TIMESHEET_SORT_FIELDS = ["date", "hours", "nurseName", "agencyName"] as const;

/** The query string of the timesheet list and of its CSV export, so both read the same filters, `q`, `sort` and date window. */
export const timesheetQuery = withDateWindow({
  ...pageQuery,
  ...searchQuery,
  ...sortQuery(TIMESHEET_SORT_FIELDS),
  nurseId: z.string().optional(),
  agencyId: z.string().optional(),
});

const nurse = alias(users, "nurse");
const agency = alias(users, "agency");

// `during` exists only in SQL (migration 0001), so it handles night shifts for us.
const hours = sql<number>`extract(epoch from upper("shifts"."during") - lower("shifts"."during")) / 3600.0`;

/** A nurse or an agency only ever sees their own rows. Only the admin can filter by nurse or agency. */
export const timesheetScope = (user: SessionUser, query: Pick<z.infer<typeof timesheetQuery>, "nurseId" | "agencyId">) =>
  user.role === "nurse"
    ? { nurseId: user.id }
    : user.role === "agency"
      ? { agencyId: user.id }
      : { nurseId: query.nurseId, agencyId: query.agencyId };

type TimesheetFilter = DateWindow & {
  /** Scope: only this nurse's shifts. */
  nurseId?: string;
  /** Scope: only this agency's shifts. */
  agencyId?: string;
  /** Case-insensitive "contains" on the shift id, the role, the nurse's name and the agency's name. */
  q?: string;
  sort?: Sort<(typeof TIMESHEET_SORT_FIELDS)[number]>;
  limit?: number;
  offset?: number;
  /** Set to false to skip the count query (the export asks for it once, then pages without it). */
  countTotal?: boolean;
  /**
   * F20: keyset paging for the CSV export, on the default order only (date, start, id): the rows strictly after this one. No
   * OFFSET, so a late batch reads only its own rows, and a shift filled mid-export never shifts the next batch.
   */
  after?: { date: string; startTime: string; shiftId: string };
};

/**
 * One row per filled shift dated today or earlier (AGENTS.md rule 45); a date window narrows inside that, never past it. The one place that filters,
 * searches, sorts and scopes timesheets (the list and the CSV export). Date, then start time, by default.
 */
export async function listTimesheets(filter: TimesheetFilter = {}) {
  const conditions: (SQL | undefined)[] = [eq(shifts.status, "filled"), lte(shifts.date, today()), inWindow(shifts.date, filter)];
  if (filter.nurseId) conditions.push(eq(shifts.claimedBy, filter.nurseId));
  if (filter.agencyId) conditions.push(eq(shifts.agencyId, filter.agencyId));
  conditions.push(
    search(filter.q, {
      table: shifts,
      key: shifts.id,
      text: [shifts.id, shifts.role],
      userNames: [shifts.claimedBy, shifts.agencyId],
      scope: [[shifts.claimedBy, filter.nurseId], [shifts.agencyId, filter.agencyId]],
    }),
  );
  const where = and(...conditions);
  // Keyset: `(date, start_time, length(id), id) > (after)` is the default order, read forwards along `shifts_filled_date_order_idx`.
  const after = filter.after && !filter.sort ? filter.after : undefined;
  const paged = after
    ? and(where, sql`(${shifts.date}, ${shifts.startTime}, length(${shifts.id}), ${shifts.id}) > (${after.date}::date, ${after.startTime}::time, ${after.shiftId.length}, ${after.shiftId})`)
    : where;

  const idOrder = [sql`length(${shifts.id})`, shifts.id];
  const columns = {
    shiftId: shifts.id,
    date: shifts.date,
    startTime: shifts.startTime,
    endTime: shifts.endTime,
    hours: hours.mapWith(Number),
    role: shifts.role,
    nurseId: nurse.id,
    nurseName: nurse.name,
    agencyId: agency.id,
    agencyName: agency.name,
  };
  const order = orderFor(
    filter.sort,
    { date: [shifts.date, shifts.startTime], hours: [hours], nurseName: [nurse.name], agencyName: [agency.name] },
    idOrder,
    [sql`${shifts.date}`, sql`${shifts.startTime}`, ...idOrder.map((column) => sql`${column}`)],
  );

  // F7: when the order needs nothing from the nurse or the agency, the page is picked from `shifts` alone and only those rows
  // are joined to their names (see `listAuditLog`). The export pages by offset, so every batch used to join every row it skipped:
  // the whole export took 3.6 s for 24,000 rows and the batch at offset 24,000 took 311 ms. Sorting by a name joins first.
  const byName = filter.sort?.field === "nurseName" || filter.sort?.field === "agencyName";
  let query;
  if (filter.limit && !byName) {
    const page = db.select({ id: shifts.id }).from(shifts).where(paged).orderBy(...order).limit(filter.limit).offset(filter.offset ?? 0);
    query = db
      .select(columns)
      .from(shifts)
      .innerJoin(nurse, eq(nurse.id, shifts.claimedBy))
      .innerJoin(agency, eq(agency.id, shifts.agencyId))
      .where(sql`${shifts.id} = any(array(${page}))`)
      .orderBy(...order)
      .$dynamic();
  } else {
    query = db
      .select(columns)
      .from(shifts)
      .innerJoin(nurse, eq(nurse.id, shifts.claimedBy))
      .innerJoin(agency, eq(agency.id, shifts.agencyId))
      .where(paged)
      .orderBy(...order)
      .$dynamic();
    if (filter.limit) query.limit(filter.limit);
    if (filter.offset) query.offset(filter.offset);
  }

  const [rows, sums] = await Promise.all([query, filter.countTotal === false ? { total: 0, hours: 0 } : countWhere(where)]);
  const timesheets = rows.map((row) => ({ ...row, startTime: row.startTime.slice(0, 5), endTime: row.endTime.slice(0, 5) }));
  return { timesheets, total: sums.total, hours: sums.hours };
}

/** The rows and (F20) their hours, in the one count query `X-Total-Count` already needs: `X-Total-Hours` costs no extra round trip. */
async function countWhere(where: SQL | undefined): Promise<{ total: number; hours: number }> {
  const [{ total, hours: sum }] = await db
    .select({ total: count(), hours: sql<number>`coalesce(sum(${hours}), 0)`.mapWith(Number) })
    .from(shifts)
    .where(where);
  return { total, hours: Math.round(sum * 100) / 100 };
}
