import { and, count, desc, eq, gte, sql, type SQL } from "drizzle-orm";
import { db, type Db } from "@/db/client";
import { credentials, users } from "@/db/schema";
import { inInstantWindow, type InstantWindow } from "./date-window";
import { orderFor, type Sort } from "./http";
import { search } from "./search";

// ponytail: "today" is the server's UTC date. The spec says no time zone conversion; use the
// facility's zone here if a day boundary ever needs to be exact.
export const today = (): string => new Date().toISOString().slice(0, 10);

/**
 * AGENTS.md rule 30: only an approved credential that has not expired allows claims.
 * "Not expired" is judged on the day of the shift, through the expiry date itself. Judging it
 * against today's date would make the spec's own example (nurse-1, valid until 2027-01-01, claiming
 * an October 2026 shift) start failing on the calendar day her credential runs out.
 */
export async function hasValidCredential(nurseId: string, onDate: string): Promise<boolean> {
  const [valid] = await db
    .select({ id: credentials.id })
    .from(credentials)
    .where(
      and(eq(credentials.nurseId, nurseId), eq(credentials.status, "approved"), gte(credentials.expiresOn, onDate)),
    )
    .limit(1);
  return valid !== undefined;
}

export const MAX_FILE_BYTES = 4 * 1024 * 1024;

/** The one credential shape every route returns. The file bytes never leave through JSON. */
export const credentialShape = {
  id: credentials.id,
  nurseId: credentials.nurseId,
  nurseName: users.name,
  expiresOn: credentials.expiresOn,
  status: credentials.status,
  fileName: credentials.fileName,
  hasFile: sql<boolean>`${credentials.fileData} is not null`,
  createdAt: credentials.createdAt,
  reviewedBy: credentials.reviewedBy,
  reviewedAt: credentials.reviewedAt,
};

export const selectCredentials = (executor: Pick<Db, "select"> = db) =>
  executor.select(credentialShape).from(credentials).innerJoin(users, eq(users.id, credentials.nurseId));

export const CREDENTIAL_SORT_FIELDS = ["createdAt", "expiresOn", "nurseName", "status"] as const;

type CredentialFilter = InstantWindow & {
  /** Scope: only this nurse's credentials. */
  nurseId?: string;
  status?: (typeof credentials.$inferSelect)["status"];
  /** Case-insensitive "contains" on the nurse's name, the nurse's id and the file name. */
  q?: string;
  sort?: Sort<(typeof CREDENTIAL_SORT_FIELDS)[number]>;
  limit?: number;
  offset?: number;
};

// Ids are "cred-<n>", so shorter-then-alphabetical is numeric order.
const idOrder = [sql`length(${credentials.id})`, credentials.id];

/** The one place that filters, searches, sorts and scopes credentials (the list, and any later export). Newest first by default. */
export async function listCredentials(filter: CredentialFilter = {}) {
  const conditions: (SQL | undefined)[] = [];
  if (filter.nurseId) conditions.push(eq(credentials.nurseId, filter.nurseId));
  if (filter.status) conditions.push(eq(credentials.status, filter.status));
  conditions.push(inInstantWindow(credentials.createdAt, filter));
  conditions.push(
    search(filter.q, {
      table: credentials,
      key: credentials.id,
      text: [credentials.fileName, credentials.nurseId],
      userNames: [credentials.nurseId],
      scope: [[credentials.nurseId, filter.nurseId]],
    }),
  );
  const where = and(...conditions);

  const query = selectCredentials()
    .where(where)
    .orderBy(
      ...orderFor(
        filter.sort,
        {
          createdAt: [credentials.createdAt],
          expiresOn: [credentials.expiresOn],
          nurseName: [users.name],
          status: [sql`${credentials.status}::text`],
        },
        idOrder,
        [desc(credentials.createdAt), sql`length(${credentials.id}) desc`, desc(credentials.id)],
      ),
    )
    .$dynamic();
  if (filter.limit) query.limit(filter.limit);
  if (filter.offset) query.offset(filter.offset);

  const [credentialRows, [{ total }]] = await Promise.all([query, db.select({ total: count() }).from(credentials).where(where)]);
  return { credentials: credentialRows, total };
}
