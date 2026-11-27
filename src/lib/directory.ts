import { and, count, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db/client";
import { cancellations, shifts, users } from "@/db/schema";
import type { SessionUser } from "./auth";
import { escapeLike } from "./http";

type DirectoryFilter = {
  /** Exactly these people (up to 100), as far as the caller may see them. */
  ids?: string[];
  /** Case-insensitive "contains" on the name. */
  q?: string;
  role?: SessionUser["role"];
  limit: number;
  offset?: number;
};

/**
 * Which people the caller may see (B14, decided by the owner). A person the caller may not see is left out of the answer
 * like an unknown id, so nothing says they exist.
 *
 *   admin:  everyone.
 *   agency: every agency, and the nurses who hold one of its shifts now (`shifts.claimed_by`) or held one (`cancellations.previous_nurse_id`).
 *   nurse:  every agency, and themself.
 *
 * Timesheets are not a table: a timesheet row is a filled shift, so the first case already covers it.
 *
 * The agency's two checks are `exists` probes for one nurse each, on `(claimed_by, agency_id)` and
 * `(previous_nurse_id, agency_id)` (migration 0007). Each probe reads one index entry, however many shifts the nurse or the
 * agency has, and they only run for people the name search or the id list already found. Nothing walks an agency's shifts.
 */
function visibleTo(viewer: SessionUser): SQL | undefined {
  if (viewer.role === "admin") return undefined;
  const agencies = eq(users.role, "agency");
  if (viewer.role === "nurse") return or(agencies, eq(users.id, viewer.id));
  const holds = sql`exists (select 1 from ${shifts} where ${shifts.claimedBy} = ${users.id} and ${shifts.agencyId} = ${viewer.id})`;
  const held = sql`exists (select 1 from ${cancellations} where ${cancellations.previousNurseId} = ${users.id} and ${cancellations.agencyId} = ${viewer.id})`;
  return or(agencies, and(eq(users.role, "nurse"), or(holds, held)));
}

/**
 * The people the caller may see, by id or by name: `{ id, name, role }` and nothing else, sorted by name then id.
 * `total` is the whole match, so a page can say "showing X of N".
 */
export async function listDirectory(viewer: SessionUser, filter: DirectoryFilter) {
  const conditions: (SQL | undefined)[] = [visibleTo(viewer)];
  if (filter.ids) conditions.push(inArray(users.id, filter.ids));
  if (filter.q) conditions.push(ilike(users.name, `%${escapeLike(filter.q)}%`));
  if (filter.role) conditions.push(eq(users.role, filter.role));
  const where = and(...conditions);

  const [people, [{ total }]] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(where)
      .orderBy(users.name, users.id)
      .limit(filter.limit)
      .offset(filter.offset ?? 0),
    db.select({ total: count() }).from(users).where(where),
  ]);
  return { people, total };
}
