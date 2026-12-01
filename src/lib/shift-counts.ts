import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { cancellations, shifts } from "@/db/schema";
import { inWindow, type DateWindow } from "./date-window";
import { notDeleted } from "./shifts";

// "Cancelled" is not a stored status: a cancel reopens the shift (spec). Until PENDING.md item 3 is
// answered, it means "open now, and reopened by a cancel". It is already inside `open`, so
// open + filled is always the total. A shift claimed again after a cancel is no longer counted.
//
// F7: `id in (select ...)` with nothing from the outer query inside is built once into a hash and probed per shift. The old
// `exists (select 1 ... where shift_id = shifts.id)` ran its own index lookup for every open shift: 143 ms at 50,000 shifts, and
// the cost grew with the table on every 15-second refresh of every page that shows counts. An agency's count only builds the
// hash from that agency's own cancellations (`cancellations.agency_id`, migration 0005).
const reopenedByCancel = (agencyId?: string) =>
  sql`${shifts.id} in (select ${cancellations.shiftId} from ${cancellations}${agencyId ? sql` where ${eq(cancellations.agencyId, agencyId)}` : sql``})`;

/** Shift counts per status in one grouped query, for every agency or for one, over every date or only a date window. */
export async function countShifts(agencyId?: string, window: DateWindow = {}) {
  const [row] = await db
    .select({
      open: sql<number>`count(*) filter (where ${shifts.status} = 'open')`.mapWith(Number),
      filled: sql<number>`count(*) filter (where ${shifts.status} = 'filled')`.mapWith(Number),
      cancelled: sql<number>`count(*) filter (where ${shifts.status} = 'open' and ${reopenedByCancel(agencyId)})`.mapWith(Number),
      total: count(),
    })
    .from(shifts)
    .where(and(notDeleted, agencyId ? eq(shifts.agencyId, agencyId) : undefined, inWindow(shifts.date, window)));
  const { total, ...counts } = row;
  return { counts, total };
}
