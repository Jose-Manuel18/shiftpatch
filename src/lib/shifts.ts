import { and, count, eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db/client";
import { shifts, users } from "@/db/schema";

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

type ShiftFilter = {
  agencyId?: string;
  status?: Shift["status"];
  claimedBy?: string;
  limit?: number;
  offset?: number;
};

/**
 * Lists shifts in the order they were created (seed first, newest post last). With no `limit` it
 * returns every match, because the spec's `GET /api/shifts` "lists every shift" with no paging.
 */
export async function listShifts(filter: ShiftFilter = {}): Promise<{ shifts: Shift[]; total: number }> {
  const conditions: SQL[] = [];
  if (filter.agencyId) conditions.push(eq(shifts.agencyId, filter.agencyId));
  if (filter.status) conditions.push(eq(shifts.status, filter.status));
  if (filter.claimedBy) conditions.push(eq(shifts.claimedBy, filter.claimedBy));
  const where = and(...conditions);

  // Ids are "shift-<n>", so shorter-then-alphabetical is numeric order: shift-2 before shift-10.
  const query = selectShifts().where(where).orderBy(sql`length(${shifts.id})`, shifts.id).$dynamic();
  if (filter.limit) query.limit(filter.limit);
  if (filter.offset) query.offset(filter.offset);

  const [rows, [{ total }]] = await Promise.all([query, db.select({ total: count() }).from(shifts).where(where)]);
  return { shifts: rows.map(toShift), total };
}
