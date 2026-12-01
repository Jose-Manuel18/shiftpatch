import { and, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db/client";
import { cancellations, cancelReason } from "@/db/schema";
import { countByValue } from "./filter-counts";
import { inInstantWindow, type InstantWindow } from "./date-window";
import { orderFor, type Sort } from "./http";
import { search } from "./search";

export const CANCELLATION_SORT_FIELDS = ["createdAt", "shiftId", "reason"] as const;

type CancellationFilter = InstantWindow & {
  /** Scope: only cancellations of this agency's shifts. */
  agencyId?: string;
  /** Scope: only cancellations of shifts this nurse held. */
  previousNurseId?: string;
  /** One or more shift ids. The admin table asks for a whole page of shifts in one call. */
  shiftIds?: string[];
  reason?: (typeof cancellations.$inferSelect)["reason"];
  /** Case-insensitive "contains" on the shift id and the previous nurse's name. */
  q?: string;
  sort?: Sort<(typeof CANCELLATION_SORT_FIELDS)[number]>;
  limit?: number;
  offset?: number;
  /** F20: also count each reason (and "all") with the same scope, search and dates, in one query. */
  withCounts?: boolean;
};

/** The one place that filters, searches, sorts and scopes cancellations (the list, and any later export). Newest first by default. */
export async function listCancellations(filter: CancellationFilter = {}) {
  const conditions: (SQL | undefined)[] = [];
  if (filter.agencyId) conditions.push(eq(cancellations.agencyId, filter.agencyId));
  if (filter.previousNurseId) conditions.push(eq(cancellations.previousNurseId, filter.previousNurseId));
  if (filter.shiftIds?.length) conditions.push(inArray(cancellations.shiftId, filter.shiftIds));
  conditions.push(inInstantWindow(cancellations.createdAt, filter));
  conditions.push(
    search(filter.q, {
      table: cancellations,
      key: cancellations.id,
      text: [cancellations.shiftId],
      userNames: [cancellations.previousNurseId],
      scope: [[cancellations.agencyId, filter.agencyId], [cancellations.previousNurseId, filter.previousNurseId]],
    }),
  );
  const where = and(...conditions, filter.reason ? eq(cancellations.reason, filter.reason) : undefined);

  const idOrder = [sql`length(${cancellations.shiftId})`, cancellations.shiftId];
  const query = db
    .select({
      id: cancellations.id,
      shiftId: cancellations.shiftId,
      reason: cancellations.reason,
      previousNurseId: cancellations.previousNurseId,
      cancelledBy: cancellations.cancelledBy,
      createdAt: cancellations.createdAt,
    })
    .from(cancellations)
    .where(where)
    .orderBy(
      ...orderFor(
        filter.sort,
        { createdAt: [cancellations.createdAt], shiftId: idOrder, reason: [sql`${cancellations.reason}::text`] },
        [cancellations.id],
        [desc(cancellations.createdAt), desc(cancellations.id)],
      ),
    )
    .$dynamic();
  if (filter.limit) query.limit(filter.limit);
  if (filter.offset) query.offset(filter.offset);

  const [rows, [{ total }], counts] = await Promise.all([
    query,
    db.select({ total: count() }).from(cancellations).where(where),
    filter.withCounts ? countByValue(cancellations, cancellations.reason, cancelReason.enumValues, and(...conditions)) : undefined,
  ]);
  return { cancellations: rows, total, counts };
}
