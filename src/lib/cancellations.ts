import { and, count, desc, eq, ilike, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db/client";
import { cancellations, shifts } from "@/db/schema";
import { orderFor, search, type Sort } from "./http";
import { userIdsNamed } from "./users";

export const CANCELLATION_SORT_FIELDS = ["createdAt", "shiftId", "reason"] as const;

type CancellationFilter = {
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
};

/** The one place that filters, searches, sorts and scopes cancellations (the list, and any later export). Newest first by default. */
export async function listCancellations(filter: CancellationFilter = {}) {
  const conditions: (SQL | undefined)[] = [];
  if (filter.agencyId) conditions.push(eq(shifts.agencyId, filter.agencyId));
  if (filter.previousNurseId) conditions.push(eq(cancellations.previousNurseId, filter.previousNurseId));
  if (filter.shiftIds?.length) conditions.push(inArray(cancellations.shiftId, filter.shiftIds));
  if (filter.reason) conditions.push(eq(cancellations.reason, filter.reason));
  conditions.push(
    search(filter.q, (like) => [
      ilike(cancellations.shiftId, like),
      inArray(cancellations.previousNurseId, userIdsNamed(like)),
    ]),
  );
  const where = and(...conditions);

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
    .innerJoin(shifts, eq(shifts.id, cancellations.shiftId))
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

  const [rows, [{ total }]] = await Promise.all([
    query,
    db.select({ total: count() }).from(cancellations).innerJoin(shifts, eq(shifts.id, cancellations.shiftId)).where(where),
  ]);
  return { cancellations: rows, total };
}
