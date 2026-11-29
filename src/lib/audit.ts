import { db, type Db } from "@/db/client";
import { auditLog } from "@/db/schema";

// This file must not import `./http`: `http` imports it (`route()` logs refusals), and a cycle breaks the
// production build ("Cannot access before initialization"). The audit log list lives in `./audit-log`.

type Entry = Pick<typeof auditLog.$inferInsert, "actorId" | "action" | "outcome" | "target" | "detail">;

/** Writes one audit row (AGENTS.md rule 33). Pass the transaction when the change must roll back with it. */
export async function audit(entry: Entry, executor: Pick<Db, "insert"> = db): Promise<void> {
  await executor.insert(auditLog).values(entry);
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
