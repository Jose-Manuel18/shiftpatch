import { and, count, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { auditLog, users } from "@/db/schema";
import { inInstantWindow, withInstantWindow, type InstantWindow } from "./date-window";
import { countByValue } from "./filter-counts";
import { includeCountsQuery, orderFor, pageQuery, searchQuery, sortQuery, type Sort } from "./http";
import { search } from "./search";

export const AUDIT_SORT_FIELDS = ["createdAt", "action", "actorName"] as const;

const auditShape = {
  ...pageQuery,
  ...searchQuery,
  ...sortQuery(AUDIT_SORT_FIELDS),
  actorId: z.string().optional(),
  outcome: z.enum(["ok", "denied"]).optional(),
  /** F20: one exact action (`shift.claim`, `POST /api/auth/login`), newest first from `audit_log_action_idx`. Empty means none. */
  action: z
    .string()
    .trim()
    .max(100, "must be at most 100 characters")
    .optional()
    .transform((value) => value || undefined),
};

/** The query string of the audit log list and of its CSV export, so both read the same filters, `q` and `sort`. */
export const auditQuery = withInstantWindow(auditShape);

/** The list's query string: the export's, plus `includeCounts` (F20). */
export const auditListQuery = withInstantWindow({ ...auditShape, ...includeCountsQuery });

export const AUDIT_OUTCOMES = ["ok", "denied"] as const;

type AuditFilter = InstantWindow & {
  actorId?: string;
  outcome?: "ok" | "denied";
  /** Case-insensitive "contains" on the actor's name, the action and the target. Not the detail. */
  q?: string;
  /** F20: one exact action. */
  action?: string;
  sort?: Sort<(typeof AUDIT_SORT_FIELDS)[number]>;
  limit?: number;
  offset?: number;
  /** Set to false to skip the count query (the export asks for it once, then pages without it). */
  countTotal?: boolean;
  /** F20: also count each outcome (and "all") with the same filters, search and dates, in one query. */
  withCounts?: boolean;
  /**
   * F20: keyset paging for the CSV export, on the default order only (newest first): the rows strictly after this one. No OFFSET,
   * so a batch deep in the log reads only its own 1,000 rows, and a row written mid-export never shifts the next batch.
   */
  after?: { id: number };
};

/** The one place that filters, searches and sorts the audit log (the list and the CSV export). Newest first by default. */
export async function listAuditLog(filter: AuditFilter = {}) {
  const conditions: (SQL | undefined)[] = [];
  if (filter.actorId) conditions.push(eq(auditLog.actorId, filter.actorId));
  if (filter.action) conditions.push(eq(auditLog.action, filter.action));
  conditions.push(inInstantWindow(auditLog.createdAt, filter));
  conditions.push(
    search(filter.q, {
      table: auditLog,
      key: auditLog.id,
      text: [auditLog.action, auditLog.target],
      userNames: [auditLog.actorId],
    }),
  );
  const base = and(...conditions);
  const where = and(base, filter.outcome ? eq(auditLog.outcome, filter.outcome) : undefined);
  // Keyset: `(created_at, id) < (after)` matches the default order read backwards along `audit_log_created_idx`. The last row's
  // time is read back from the table, never from the JavaScript Date, which keeps milliseconds only and would skip rows.
  const paged =
    filter.after && !filter.sort
      ? and(where, sql`(${auditLog.createdAt}, ${auditLog.id}) < ((select l.created_at from audit_log l where l.id = ${filter.after.id}), ${filter.after.id})`)
      : where;

  const columns = {
    id: auditLog.id,
    createdAt: auditLog.createdAt,
    actorId: auditLog.actorId,
    actorName: users.name,
    action: auditLog.action,
    outcome: auditLog.outcome,
    target: auditLog.target,
    detail: auditLog.detail,
  };
  const order = orderFor(
    filter.sort,
    { createdAt: [auditLog.createdAt], action: [auditLog.action], actorName: [users.name] },
    [auditLog.id],
    [desc(auditLog.createdAt), desc(auditLog.id)],
  );

  // F7: when the order needs nothing from `users`, the page is picked from `audit_log` alone and only those rows are read in
  // full and joined to their actor (`id = any(array(...))` is an index probe per id, whatever the cost settings: a plain join
  // on the page chose a Seq Scan of the whole table at the default `random_page_cost`). Joined first, every row the OFFSET skips was joined too: the last 1,000 rows of 100,000 took 251 ms and the
  // whole CSV export 11 s (it pages by offset); now 52 ms. A search that matches 40% of the log joined all 40,000 matches
  // before keeping 10: 479 ms, now 197 ms. Sorting by the actor's name has to join first.
  let query;
  if (filter.limit && filter.sort?.field !== "actorName") {
    const page = db.select({ id: auditLog.id }).from(auditLog).where(paged).orderBy(...order).limit(filter.limit).offset(filter.offset ?? 0);
    query = db
      .select(columns)
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.actorId))
      .where(sql`${auditLog.id} = any(array(${page}))`)
      .orderBy(...order)
      .$dynamic();
  } else {
    query = db.select(columns).from(auditLog).leftJoin(users, eq(users.id, auditLog.actorId)).where(paged).orderBy(...order).$dynamic();
    if (filter.limit) query.limit(filter.limit);
    if (filter.offset) query.offset(filter.offset);
  }

  if (filter.countTotal === false) return { entries: await query, total: 0, counts: undefined };
  const [entries, [{ total }], counts] = await Promise.all([
    query,
    db.select({ total: count() }).from(auditLog).where(where),
    filter.withCounts ? countByValue(auditLog, auditLog.outcome, AUDIT_OUTCOMES, base) : undefined,
  ]);
  return { entries, total, counts };
}
