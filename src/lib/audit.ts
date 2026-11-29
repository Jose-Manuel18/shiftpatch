import { sql } from "drizzle-orm";
import { db, type Db } from "@/db/client";
import { auditLog } from "@/db/schema";

// This file must not import `./http`: `http` imports it (`route()` logs refusals), and a cycle breaks the
// production build ("Cannot access before initialization"). The audit log list lives in `./audit-log`.

type Entry = Pick<typeof auditLog.$inferInsert, "actorId" | "action" | "outcome" | "target" | "detail">;

/** Writes one audit row (AGENTS.md rule 33). Pass the transaction when the change must roll back with it. */
export async function audit(entry: Entry, executor: Pick<Db, "insert"> = db): Promise<void> {
  await executor.insert(auditLog).values(entry);
}

/** One person's refused attempts are logged up to this many in any 15 minutes (B17). The last of them is the `audit.paused` row. */
export const MAX_REFUSALS_LOGGED = 60;
/** The action of the row that says "this person's refusals are not being logged for now". */
export const AUDIT_PAUSED = "audit.paused";

type Refusal = { actorId: string; action: string; detail: Record<string, unknown> };

/**
 * Writes the audit row for a signed-in person's refused attempt (rule 33), up to `MAX_REFUSALS_LOGGED` rows for that person in
 * any 15 minutes. So one account that keeps asking for what it may not have cannot bury the log: rows 1 to 59 are the
 * refusals, row 60 is `audit.paused` (naming the refusal it stands for), and after that nothing is written until older rows
 * leave the window. The answer to the request never changes. Failed logins are not counted here: the login limit caps them,
 * and counting them would let a stranger who guesses at someone's password hide that person's own refusals.
 *
 * One statement, so the count and the write are one round trip. Two refusals at the very same moment can both see the same
 * count, so a burst may pass the cap by the few requests that were in flight together. The clock is Postgres `now()`, the
 * same one that stamps `created_at`.
 */
export async function auditRefused({ actorId, action, detail }: Refusal): Promise<void> {
  const paused = { reason: "Too many refused attempts: no more are logged for this person for up to 15 minutes", limit: MAX_REFUSALS_LOGGED, action };
  await db.execute(sql`
    with recent as (
      select count(*)::int as n from audit_log
      where actor_id = ${actorId} and outcome = 'denied' and action <> 'auth.login' and created_at > now() - interval '15 minutes'
    )
    insert into audit_log (actor_id, action, outcome, detail)
    select ${actorId},
      case when n < ${MAX_REFUSALS_LOGGED - 1} then ${action} else ${AUDIT_PAUSED} end,
      'denied',
      case when n < ${MAX_REFUSALS_LOGGED - 1} then ${JSON.stringify(detail)}::jsonb else ${JSON.stringify(paused)}::jsonb end
    from recent where n < ${MAX_REFUSALS_LOGGED}
  `);
}

/** The audit `action` for a refused request, such as `POST /api/shifts/shift-1/claim`. */
export const requestAction = (request: Request) => `${request.method} ${new URL(request.url).pathname}`;

// `requireUser` records who signed in here, so `route()` can log a 400 or 404 for that user later in the same request.
const signedIn = new WeakMap<Request, string>();

export const rememberSignedIn = (request: Request, userId: string) => void signedIn.set(request, userId);

/**
 * Logs a 400 or 404 for a signed-in user (rule 33), under the same per-person cap as every refusal (`auditRefused`).
 * Requests with no valid token leave no row, so strangers cannot fill the log. A failure to write the row never
 * replaces the answer the caller was about to give.
 */
export async function auditRefusal(request: Request, status: number, reason: string): Promise<void> {
  const actorId = signedIn.get(request);
  if (!actorId) return;
  try {
    await auditRefused({ actorId, action: requestAction(request), detail: { status, reason } });
  } catch (error) {
    console.error(error);
  }
}
