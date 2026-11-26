import { alias } from "drizzle-orm/pg-core";
import { and, count, eq, ilike, inArray, lte, sql, type SQL } from "drizzle-orm";
import { db } from "@/db/client";
import { shifts, users } from "@/db/schema";
import { today } from "./credentials";
import { orderFor, search, type Sort } from "./http";
import { userIdsNamed } from "./users";

export const TIMESHEET_SORT_FIELDS = ["date", "hours", "nurseName", "agencyName"] as const;

const nurse = alias(users, "nurse");
const agency = alias(users, "agency");

// `during` exists only in SQL (migration 0001), so it handles night shifts for us.
const hours = sql<number>`extract(epoch from upper("shifts"."during") - lower("shifts"."during")) / 3600.0`;

type TimesheetFilter = {
  /** Scope: only this nurse's shifts. */
  nurseId?: string;
  /** Scope: only this agency's shifts. */
  agencyId?: string;
  /** Case-insensitive "contains" on the shift id, the role, the nurse's name and the agency's name. */
  q?: string;
  sort?: Sort<(typeof TIMESHEET_SORT_FIELDS)[number]>;
  limit?: number;
  offset?: number;
};

/**
 * One row per filled shift dated today or earlier (AGENTS.md rule 45). The one place that filters,
 * searches, sorts and scopes timesheets (the list, and any later export). Date, then start time, by default.
 */
export async function listTimesheets(filter: TimesheetFilter = {}) {
  const conditions: (SQL | undefined)[] = [eq(shifts.status, "filled"), lte(shifts.date, today())];
  if (filter.nurseId) conditions.push(eq(shifts.claimedBy, filter.nurseId));
  if (filter.agencyId) conditions.push(eq(shifts.agencyId, filter.agencyId));
  conditions.push(
    search(filter.q, (like) => [
      ilike(shifts.id, like),
      ilike(shifts.role, like),
      inArray(shifts.claimedBy, userIdsNamed(like)),
      inArray(shifts.agencyId, userIdsNamed(like)),
    ]),
  );
  const where = and(...conditions);

  const idOrder = [sql`length(${shifts.id})`, shifts.id];
  const query = db
    .select({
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
    })
    .from(shifts)
    .innerJoin(nurse, eq(nurse.id, shifts.claimedBy))
    .innerJoin(agency, eq(agency.id, shifts.agencyId))
    .where(where)
    .orderBy(
      ...orderFor(
        filter.sort,
        { date: [shifts.date, shifts.startTime], hours: [hours], nurseName: [nurse.name], agencyName: [agency.name] },
        idOrder,
        [sql`${shifts.date}`, sql`${shifts.startTime}`, ...idOrder.map((column) => sql`${column}`)],
      ),
    )
    .$dynamic();
  if (filter.limit) query.limit(filter.limit);
  if (filter.offset) query.offset(filter.offset);

  const [rows, [{ total }]] = await Promise.all([query, db.select({ total: count() }).from(shifts).where(where)]);
  const timesheets = rows.map((row) => ({ ...row, startTime: row.startTime.slice(0, 5), endTime: row.endTime.slice(0, 5) }));
  return { timesheets, total };
}
