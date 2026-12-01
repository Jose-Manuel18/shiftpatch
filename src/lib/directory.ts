import { and, count, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
import { db } from "@/db/client";
import { cancellations, shifts, userRole, users } from "@/db/schema";
import { countByValue } from "./filter-counts";
import type { SessionUser } from "./auth";
import { escapeLike } from "./http";

type DirectoryFilter = {
  /** Exactly these people (up to 100), as far as the caller may see them. */
  ids?: string[];
  /** Case-insensitive "contains" on the name or the id, and for the admin also on the email (F20). */
  q?: string;
  role?: SessionUser["role"];
  limit: number;
  offset?: number;
  /** F20: also count each role (and "all") with the same search, for the People list's filter. */
  withCounts?: boolean;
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
 * F20: `q` on the name, the id and (for the admin only) the email, as the ids of the people found, combined as in `search()` (B12).
 * The name and the id are one `OR`, which Postgres answers with its two trigram indexes at once (a BitmapOr) for a rare match and
 * with one read of the table for a common one. The email is its own branch: in the same `OR` its poor estimate made Postgres read
 * the whole table even for a rare match. Only the admin matches on the email: anyone else could otherwise learn which address
 * belongs to a person they can see.
 */
function matching(viewer: SessionUser, q: string): SQL {
  const like = `%${escapeLike(q)}%`;
  const ids = (where: SQL | undefined) => db.select({ id: users.id }).from(users).where(where);
  const byNameOrId = ids(or(ilike(users.name, like), ilike(users.id, like)));
  const found = viewer.role === "admin" ? union(byNameOrId, ids(ilike(users.email, like))) : byNameOrId;
  return sql`${users.id} = any(array(${found}))`;
}

/**
 * The people the caller may see, by id, by `q`, or every one of them a page at a time (F20, `browse`), with `{ id, name, role }`
 * and nothing else, sorted by name then id (`users_name_order_idx`, or `users_role_name_order_idx` for one role).
 * `total` is the whole match, so a page can say "showing X of N".
 */
export async function listDirectory(viewer: SessionUser, filter: DirectoryFilter) {
  const conditions: (SQL | undefined)[] = [visibleTo(viewer)];
  if (filter.ids) conditions.push(inArray(users.id, filter.ids));
  if (filter.q) conditions.push(matching(viewer, filter.q));
  const where = and(...conditions, filter.role ? eq(users.role, filter.role) : undefined);

  const [people, [{ total }], counts] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(where)
      .orderBy(users.name, users.id)
      .limit(filter.limit)
      .offset(filter.offset ?? 0),
    db.select({ total: count() }).from(users).where(where),
    filter.withCounts ? countByValue(users, users.role, userRole.enumValues, and(...conditions)) : undefined,
  ]);
  return { people, total, counts };
}
