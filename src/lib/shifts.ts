import { and, count, eq, isNull, sql, type SQL } from "drizzle-orm";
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

/** A deleted shift (F18) is gone for every caller: no lookup, list or count returns it. */
export const notDeleted = isNull(shifts.deletedAt);

export async function findShift(id: string): Promise<Shift | undefined> {
  const [row] = await selectShifts().where(and(eq(shifts.id, id), notDeleted)).limit(1);
  return row && toShift(row);
}

export const SHIFT_SORT_FIELDS = ["id", "date", "role", "agencyName", "status"] as const;

type ShiftFilter = DateWindow & {
  agencyId?: string;
  status?: Shift["status"];
  claimedBy?: string;
  /** F20: one role, any case (`rn` finds `RN`). Exact, not "contains": `q` is the contains search. */
  role?: string;
  /**
   * Case-insensitive "contains" on the shift id, the role and the agency name, and on the claimed nurse's name when `nurseNames`
   * is set (F20).
   */
  q?: string;
  /**
   * F20: `q` also matches the name of the nurse who holds the shift. Only where the caller may see that nurse's name anyway (the
   * directory's rule, B14): the admin everywhere, an agency inside its own list. Never a nurse, and never an agency on the
   * marketplace list, or a search by name would tell them who holds another agency's shifts.
   */
  nurseNames?: boolean;
  sort?: Sort<(typeof SHIFT_SORT_FIELDS)[number]>;
  limit?: number;
  offset?: number;
};

/**
 * A date window that matches this many shifts or fewer is read through its date (or agency and date) index and sorted,
 * so the page reads only the shifts in the window. Above it, Postgres is free to walk the order index instead.
 * Why: for the default order Postgres can walk the `length(id), id` index and throw away every row outside the window,
 * a good plan when the window holds a big share of the table and a bad one (the whole agency, 10,002 rows, for 0 matches)
 * when it holds few, because it assumes the window's dates are spread evenly along the ids. Counting the window first
 * tells us which case we are in, and `X-Total-Count` has to count it anyway.
 */
const WINDOW_SORT_LIMIT = 1_000;

/**
 * Lists shifts in the order they were created (seed first, newest post last), or sorted when asked.
 * With no `limit` it returns every match, because the spec's `GET /api/shifts` "lists every shift"
 * with no paging. The one place that filters, searches, sorts and scopes shifts: the two spec lists
 * and any later export call it.
 */
export async function listShifts(filter: ShiftFilter = {}): Promise<{ shifts: Shift[]; total: number }> {
  const conditions: (SQL | undefined)[] = [notDeleted];
  if (filter.agencyId) conditions.push(eq(shifts.agencyId, filter.agencyId));
  if (filter.status) conditions.push(eq(shifts.status, filter.status));
  if (filter.claimedBy) conditions.push(eq(shifts.claimedBy, filter.claimedBy));
  if (filter.role) conditions.push(sql`lower(${shifts.role}) = ${filter.role.toLowerCase()}`);
  conditions.push(inWindow(shifts.date, filter));
  conditions.push(
    search(filter.q, {
      table: shifts,
      key: shifts.id,
      text: [shifts.id, shifts.role],
      userNames: filter.nurseNames ? [shifts.agencyId, shifts.claimedBy] : [shifts.agencyId],
      scope: [[shifts.agencyId, filter.agencyId], [shifts.claimedBy, filter.claimedBy]],
    }),
  );
  const where = and(...conditions);

  // A small window is sorted instead of walked: `length(id) + 0` is the same number, but it no longer matches the index
  // expression, so Postgres cannot read the order index for it and uses the date index for the window.
  const windowed = Boolean(filter.from || filter.to);
  const counted = windowed ? await countWhere(where) : undefined;
  const sorted = counted !== undefined && counted <= WINDOW_SORT_LIMIT;
  const idOrder = sorted ? [sql`length(${shifts.id}) + 0`, shifts.id] : [sql`length(${shifts.id})`, shifts.id];
  const defaultOrder = sorted ? [sql`length(${shifts.id}) + 0`, sql`${shifts.id}`] : [sql`length(${shifts.id})`, sql`${shifts.id}`];

  const order = orderFor(
    filter.sort,
    { id: idOrder, date: [shifts.date, shifts.startTime], role: [shifts.role], agencyName: [users.name], status: [sql`${shifts.status}::text`] },
    idOrder,
    defaultOrder,
  );

  // F7: when the order needs nothing from `users` (every sort but the agency's name) the page is picked from `shifts` alone and
  // only those rows are joined to their agency, as in `listAuditLog`. A deep page of `sort=-role` joined and sorted all 50,000
  // shifts to keep 25: 320 ms.
  let query;
  if (filter.limit && filter.sort?.field !== "agencyName") {
    const page = db.select({ id: shifts.id }).from(shifts).where(where).orderBy(...order).limit(filter.limit).offset(filter.offset ?? 0);
    query = selectShifts().where(sql`${shifts.id} = any(array(${page}))`).orderBy(...order).$dynamic();
  } else {
    query = selectShifts().where(where).orderBy(...order).$dynamic();
    if (filter.limit) query.limit(filter.limit);
    if (filter.offset) query.offset(filter.offset);
  }

  const [rows, total] = await Promise.all([query, counted ?? countWhere(where)]);
  return { shifts: rows.map(toShift), total };
}

async function countWhere(where: SQL | undefined): Promise<number> {
  const [{ total }] = await db.select({ total: count() }).from(shifts).where(where);
  return total;
}
