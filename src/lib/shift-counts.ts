import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { cancellations, shifts } from "@/db/schema";
import { inWindow, type DateWindow } from "./date-window";

// "Cancelled" is not a stored status: a cancel reopens the shift (spec). Until PENDING.md item 3 is
// answered, it means "open now, and reopened by a cancel". It is already inside `open`, so
// open + filled is always the total. A shift claimed again after a cancel is no longer counted.
const reopenedByCancel = sql`exists (select 1 from ${cancellations} where ${cancellations.shiftId} = ${shifts.id})`;

/** Shift counts per status in one grouped query, for every agency or for one, over every date or only a date window. */
export async function countShifts(agencyId?: string, window: DateWindow = {}) {
  const [row] = await db
    .select({
      open: sql<number>`count(*) filter (where ${shifts.status} = 'open')`.mapWith(Number),
      filled: sql<number>`count(*) filter (where ${shifts.status} = 'filled')`.mapWith(Number),
      cancelled: sql<number>`count(*) filter (where ${shifts.status} = 'open' and ${reopenedByCancel})`.mapWith(Number),
      total: count(),
    })
    .from(shifts)
    .where(and(agencyId ? eq(shifts.agencyId, agencyId) : undefined, inWindow(shifts.date, window)));
  const { total, ...counts } = row;
  return { counts, total };
}
