import { and, count, eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db/client";
import { shifts, users } from "@/db/schema";
import { inWindow, type DateWindow } from "./date-window";
import { orderFor, type Sort } from "./http";
import { search } from "./search";

/** The one shift shape every route returns (AGENTS.md rule 8). */
const shiftShape = {
  id: shifts.id,
  agencyId: shifts.agencyId,
  agencyName: users.name,
  role: shifts.role,
  date: shifts.date,
  startTime: shifts.startTime,
  endTime: shifts.endTime,
  status: shifts.status,
  claimedBy: shifts.claimedBy,
};

const selectShifts = () => db.select(shiftShape).from(shifts).innerJoin(users, eq(users.id, shifts.agencyId));

type ShiftRow = Awaited<ReturnType<typeof selectShifts>>[number];

/** Postgres returns times as "19:00:00". The spec wants "19:00". */
const toShift = (row: ShiftRow) => ({ ...row, startTime: row.startTime.slice(0, 5), endTime: row.endTime.slice(0, 5) });

export type Shift = ReturnType<typeof toShift>;

export async function findShift(id: string): Promise<Shift | undefined> {
  const [row] = await selectShifts().where(eq(shifts.id, id)).limit(1);
  return row && toShift(row);
}

export const SHIFT_SORT_FIELDS = ["id", "date", "role", "agencyName", "status"] as const;

type ShiftFilter = DateWindow & {
  agencyId?: string;
  status?: Shift["status"];
  claimedBy?: string;
  /** Case-insensitive "contains" on the shift id, the role and the agency name (not the nurse's name). */
  q?: string;
  sort?: Sort<(typeof SHIFT_SORT_FIELDS)[number]>;
  limit?: number;
  offset?: number;
};

// Ids are "shift-<n>", so shorter-then-alphabetical is numeric order: shift-2 before shift-10.
const idOrder = [sql`length(${shifts.id})`, shifts.id];
const defaultOrder = [sql`length(${shifts.id})`, sql`${shifts.id}`];

/**
 * Lists shifts in the order they were created (seed first, newest post last), or sorted when asked.
 * With no `limit` it returns every match, because the spec's `GET /api/shifts` "lists every shift"
 * with no paging. The one place that filters, searches, sorts and scopes shifts: the two spec lists
 * and any later export call it.
 */
export async function listShifts(filter: ShiftFilter = {}): Promise<{ shifts: Shift[]; total: number }> {
  const conditions: (SQL | undefined)[] = [];
  if (filter.agencyId) conditions.push(eq(shifts.agencyId, filter.agencyId));
  if (filter.status) conditions.push(eq(shifts.status, filter.status));
  if (filter.claimedBy) conditions.push(eq(shifts.claimedBy, filter.claimedBy));
  conditions.push(inWindow(shifts.date, filter));
  conditions.push(
    search(filter.q, {
      table: shifts,
      key: shifts.id,
      text: [shifts.id, shifts.role],
      userNames: [shifts.agencyId],
      scope: [[shifts.agencyId, filter.agencyId], [shifts.claimedBy, filter.claimedBy]],
    }),
  );
  const where = and(...conditions);

  const query = selectShifts()
    .where(where)
    .orderBy(
      ...orderFor(
        filter.sort,
        { id: idOrder, date: [shifts.date, shifts.startTime], role: [shifts.role], agencyName: [users.name], status: [sql`${shifts.status}::text`] },
        idOrder,
        defaultOrder,
      ),
    )
    .$dynamic();
  if (filter.limit) query.limit(filter.limit);
  if (filter.offset) query.offset(filter.offset);

  const [rows, [{ total }]] = await Promise.all([query, db.select({ total: count() }).from(shifts).where(where)]);
  return { shifts: rows.map(toShift), total };
}
