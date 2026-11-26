import { and, count, desc, eq, ilike, inArray, type SQL } from "drizzle-orm";
import { db, type Db } from "@/db/client";
import { auditLog, users } from "@/db/schema";
import { z } from "zod";
import { orderFor, pageQuery, search, searchQuery, sortQuery, type Sort } from "./http";
import { userIdsNamed } from "./users";

type Entry = Pick<typeof auditLog.$inferInsert, "actorId" | "action" | "outcome" | "target" | "detail">;

/** Writes one audit row (AGENTS.md rule 33). Pass the transaction when the change must roll back with it. */
export async function audit(entry: Entry, executor: Pick<Db, "insert"> = db): Promise<void> {
  await executor.insert(auditLog).values(entry);
}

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

/** The audit `action` for a refused request, such as `POST /api/shifts/shift-1/claim`. */
export const requestAction = (request: Request) => `${request.method} ${new URL(request.url).pathname}`;

// `requireUser` records who signed in here, so `route()` can log a 400 or 404 for that user later in the same request.
const signedIn = new WeakMap<Request, string>();

export const rememberSignedIn = (request: Request, userId: string) => void signedIn.set(request, userId);

/**
 * Logs a 400 or 404 for a signed-in user (rule 33). Requests with no valid token leave no row, so strangers
 * cannot fill the log. A failure to write the row never replaces the answer the caller was about to give.
 */
export async function auditRefusal(request: Request, status: number, reason: string): Promise<void> {
  const actorId = signedIn.get(request);
  if (!actorId) return;
  try {
    await audit({ actorId, action: requestAction(request), outcome: "denied", detail: { status, reason } });
  } catch (error) {
    console.error(error);
  }
}
