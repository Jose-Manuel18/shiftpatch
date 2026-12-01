import { and, count, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { emailKind, emailLog, emailStatus, users } from "@/db/schema";
import { inInstantWindow, withInstantWindow, type InstantWindow } from "./date-window";
import { countByValue } from "./filter-counts";
import { includeCountsQuery, orderFor, pageQuery, searchQuery, sortQuery, type Sort } from "./http";
import { search } from "./search";

export const EMAIL_SORT_FIELDS = ["createdAt", "kind", "status", "subject", "recipientName"] as const;

/** The query string of `GET /api/emails`. An empty `kind` or `status` means no filter, like an empty `q`. */
export const emailQuery = withInstantWindow({
  ...pageQuery,
  ...searchQuery,
  ...sortQuery(EMAIL_SORT_FIELDS),
  kind: z.enum(emailKind.enumValues).optional().or(z.literal("").transform(() => undefined)),
  status: z.enum(emailStatus.enumValues).optional().or(z.literal("").transform(() => undefined)),
  ...includeCountsQuery,
});

type EmailFilter = InstantWindow & {
  kind?: (typeof emailKind.enumValues)[number];
  status?: (typeof emailStatus.enumValues)[number];
  /** Case-insensitive "contains" on the subject, the recipient's address and the recipient's name. Not the body. */
  q?: string;
  sort?: Sort<(typeof EMAIL_SORT_FIELDS)[number]>;
  limit?: number;
  offset?: number;
  /** F20: also count each kind (and "all") with the same status, search and dates, in one query. */
  withCounts?: boolean;
};

/** The one place that filters, searches and sorts the email log (the admin's list). Newest first by default. */
export async function listEmails(filter: EmailFilter = {}) {
  const conditions: (SQL | undefined)[] = [];
  if (filter.status) conditions.push(eq(emailLog.status, filter.status));
  conditions.push(inInstantWindow(emailLog.createdAt, filter));
  conditions.push(
    search(filter.q, {
      table: emailLog,
      key: emailLog.id,
      text: [emailLog.subject, emailLog.recipientAddress],
      userNames: [emailLog.recipientId],
    }),
  );
  const where = and(...conditions, filter.kind ? eq(emailLog.kind, filter.kind) : undefined);

  const columns = {
    id: emailLog.id,
    createdAt: emailLog.createdAt,
    recipientId: emailLog.recipientId,
    recipientName: users.name,
    recipientAddress: emailLog.recipientAddress,
    kind: emailLog.kind,
    subject: emailLog.subject,
    body: emailLog.body,
    shiftId: emailLog.shiftId,
    credentialId: emailLog.credentialId,
    status: emailLog.status,
    reason: emailLog.reason,
  };
  const order = orderFor(
    filter.sort,
    {
      createdAt: [emailLog.createdAt],
      kind: [sql`${emailLog.kind}::text`],
      status: [sql`${emailLog.status}::text`],
      subject: [emailLog.subject],
      recipientName: [users.name],
    },
    [emailLog.id],
    [desc(emailLog.createdAt), desc(emailLog.id)],
  );

  // As in `listAuditLog`: unless the order needs the recipient's name, the page is picked from `email_log` alone and only its rows
  // are read in full (the body is the wide column) and joined to their recipient.
  let query;
  if (filter.limit && filter.sort?.field !== "recipientName") {
    const page = db.select({ id: emailLog.id }).from(emailLog).where(where).orderBy(...order).limit(filter.limit).offset(filter.offset ?? 0);
    query = db
      .select(columns)
      .from(emailLog)
      .innerJoin(users, eq(users.id, emailLog.recipientId))
      .where(sql`${emailLog.id} = any(array(${page}))`)
      .orderBy(...order)
      .$dynamic();
  } else {
    query = db.select(columns).from(emailLog).innerJoin(users, eq(users.id, emailLog.recipientId)).where(where).orderBy(...order).$dynamic();
    if (filter.limit) query.limit(filter.limit);
    if (filter.offset) query.offset(filter.offset);
  }

  const [rows, [{ total }], counts] = await Promise.all([
    query,
    db.select({ total: count() }).from(emailLog).where(where),
    filter.withCounts ? countByValue(emailLog, emailLog.kind, emailKind.enumValues, and(...conditions)) : undefined,
  ]);
  return { emails: rows, total, counts };
}
