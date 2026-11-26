import { and, count, desc, eq, ilike, inArray, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { auditLog, users } from "@/db/schema";
import { orderFor, pageQuery, search, searchQuery, sortQuery, type Sort } from "./http";
import { userIdsNamed } from "./users";

export const AUDIT_SORT_FIELDS = ["createdAt", "action", "actorName"] as const;

/** The query string of the audit log list and of its CSV export, so both read the same filters, `q` and `sort`. */
export const auditQuery = z.object({
  ...pageQuery,
  ...searchQuery,
  ...sortQuery(AUDIT_SORT_FIELDS),
  actorId: z.string().optional(),
  outcome: z.enum(["ok", "denied"]).optional(),
});

type AuditFilter = {
  actorId?: string;
  outcome?: "ok" | "denied";
  /** Case-insensitive "contains" on the actor's name, the action and the target. Not the detail. */
  q?: string;
  sort?: Sort<(typeof AUDIT_SORT_FIELDS)[number]>;
  limit?: number;
  offset?: number;
  /** Set to false to skip the count query (the export asks for it once, then pages without it). */
  countTotal?: boolean;
};

/** The one place that filters, searches and sorts the audit log (the list and the CSV export). Newest first by default. */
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

  if (filter.countTotal === false) return { entries: await query, total: 0 };
  const [entries, [{ total }]] = await Promise.all([query, db.select({ total: count() }).from(auditLog).where(where)]);
  return { entries, total };
}
