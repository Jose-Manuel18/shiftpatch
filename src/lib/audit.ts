import { and, count, desc, eq, ilike, inArray, type SQL } from "drizzle-orm";
import { db, type Db } from "@/db/client";
import { auditLog, users } from "@/db/schema";
import { orderFor, search, type Sort } from "./http";
import { userIdsNamed } from "./users";

type Entry = Pick<typeof auditLog.$inferInsert, "actorId" | "action" | "outcome" | "target" | "detail">;

/** Writes one audit row (AGENTS.md rule 33). Pass the transaction when the change must roll back with it. */
export async function audit(entry: Entry, executor: Pick<Db, "insert"> = db): Promise<void> {
  await executor.insert(auditLog).values(entry);
}

export const AUDIT_SORT_FIELDS = ["createdAt", "action", "actorName"] as const;

type AuditFilter = {
  actorId?: string;
  outcome?: "ok" | "denied";
  /** Case-insensitive "contains" on the actor's name, the action and the target. Not the detail. */
  q?: string;
  sort?: Sort<(typeof AUDIT_SORT_FIELDS)[number]>;
  limit?: number;
  offset?: number;
};

/** The one place that filters, searches and sorts the audit log (the list, and any later export). Newest first by default. */
export async function listAuditLog(filter: AuditFilter = {}) {
  const conditions: (SQL | undefined)[] = [];
  if (filter.actorId) conditions.push(eq(auditLog.actorId, filter.actorId));
  if (filter.outcome) conditions.push(eq(auditLog.outcome, filter.outcome));
  conditions.push(
    search(filter.q, (like) => [
      ilike(auditLog.action, like),
      ilike(auditLog.target, like),
      inArray(auditLog.actorId, userIdsNamed(like)),
    ]),
  );
  const where = and(...conditions);

  const query = db
    .select({
      id: auditLog.id,
      createdAt: auditLog.createdAt,
      actorId: auditLog.actorId,
      actorName: users.name,
      action: auditLog.action,
      outcome: auditLog.outcome,
      target: auditLog.target,
      detail: auditLog.detail,
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .where(where)
    .orderBy(
      ...orderFor(
        filter.sort,
        { createdAt: [auditLog.createdAt], action: [auditLog.action], actorName: [users.name] },
        [auditLog.id],
        [desc(auditLog.createdAt), desc(auditLog.id)],
      ),
    )
    .$dynamic();
  if (filter.limit) query.limit(filter.limit);
  if (filter.offset) query.offset(filter.offset);

  const [entries, [{ total }]] = await Promise.all([query, db.select({ total: count() }).from(auditLog).where(where)]);
  return { entries, total };
}
