import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { shifts } from "@/db/schema";
import { reportAfterResponse } from "@/lib/analytics/server";
import { audit } from "@/lib/audit";
import { deny, requireUser } from "@/lib/auth";
import { HttpError, json, methodNotAllowed, route } from "@/lib/http";
import { findShift, notDeleted } from "@/lib/shifts";

const FILLED = "Shift is filled. Cancel it before deleting it";

// One shift, in the spec's shape: the same object the lists return, so a shift page can load on its own.
// Any signed-in role may read it, because any role may list every shift (AGENTS.md rule 38).
export const GET = route(async (request, context: { params: Promise<{ id: string }> }) => {
  await requireUser(request);
  const { id } = await context.params;
  const shift = await findShift(id);
  if (!shift) throw new HttpError(404, "Shift not found");
  return json(shift, 200, { "Cache-Control": "private, no-store" });
});

/**
 * F18: takes back a shift nobody holds. Allowed for the agency that owns it and the admin. A filled shift is refused with 409:
 * it is cancelled first, so the nurse who holds it is told (owner decision 2026-11-30). The row stays with `deleted_at` set, so the
 * audit log and the cancellation history keep pointing at it; from then on every lookup, list and count leaves it out (404).
 * Answers 204 with no body.
 */
export const DELETE = route(async (request, context: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(request, "agency", "admin");
  const { id } = await context.params;

  const shift = await findShift(id);
  if (!shift) throw new HttpError(404, "Shift not found");
  if (user.role === "agency" && shift.agencyId !== user.id) await deny(user, request);
  if (shift.status !== "open") await deny(user, request, FILLED, 409);

  const deleted = await db.transaction(async (tx) => {
    // Matches only while the shift is still open and not deleted, so a claim and a delete at the same moment cannot both pass.
    const [row] = await tx
      .update(shifts)
      .set({ deletedAt: new Date() })
      .where(and(eq(shifts.id, id), eq(shifts.status, "open"), notDeleted))
      .returning({ id: shifts.id });
    if (row) await audit({ actorId: user.id, action: "shift.delete", outcome: "ok", target: id }, tx);
    return row !== undefined;
  });
  if (!deleted) {
    // Something changed after the read above: a nurse claimed it, or another delete won. Say which, with its audit row (rule 33).
    if (await findShift(id)) await deny(user, request, FILLED, 409);
    throw new HttpError(404, "Shift not found");
  }
  reportAfterResponse(request, user, { name: "shift_deleted", agencyId: shift.agencyId });

  return new Response(null, { status: 204 });
});

export { methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
