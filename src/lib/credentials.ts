import { and, eq, gt, sql } from "drizzle-orm";
import { db, type Db } from "@/db/client";
import { credentials, users } from "@/db/schema";

// ponytail: "today" is the server's UTC date. The spec says no time zone conversion; use the
// facility's zone here if expiry ever needs to be exact around midnight.
export const today = (): string => new Date().toISOString().slice(0, 10);

/** AGENTS.md rule 30: only an approved credential that has not expired allows claims. */
export async function hasValidCredential(nurseId: string): Promise<boolean> {
  const [valid] = await db
    .select({ id: credentials.id })
    .from(credentials)
    .where(
      and(eq(credentials.nurseId, nurseId), eq(credentials.status, "approved"), gt(credentials.expiresOn, today())),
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
