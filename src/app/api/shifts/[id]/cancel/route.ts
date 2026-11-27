import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { cancellations, shifts } from "@/db/schema";
import { reportAfterResponse } from "@/lib/analytics/server";
import { audit } from "@/lib/audit";
import { deny, requireUser } from "@/lib/auth";
import { notifyShiftCancelled } from "@/lib/email/notify";
import { sendAfterResponse, type PendingSend } from "@/lib/email/send";
import { HttpError, json, methodNotAllowed, readBody, route } from "@/lib/http";
import { findShift } from "@/lib/shifts";

const Body = z.object({ reason: z.enum(["no-show", "advance"]) });

/**
 * Reopens a claimed shift. Allowed for the nurse who holds it, the agency that owns it and the
 * admin, with either reason (AGENTS.md rule 29, which may change: see PENDING.md item 2).
 */
export const POST = route(async (request, context: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(request);
  const { id } = await context.params;

  const shift = await findShift(id);
  if (!shift) throw new HttpError(404, "Shift not found");

  const isTheirs =
    user.role === "admin" ||
    (user.role === "agency" && shift.agencyId === user.id) ||
    (user.role === "nurse" && shift.claimedBy === user.id);
  if (!isTheirs) await deny(user, request);

  const { reason } = await readBody(request, Body);
  const previousNurseId = shift.claimedBy;
  if (!previousNurseId) return deny(user, request, "Shift is not claimed", 409);

  const toSend: PendingSend[] = [];
  const cancelled = await db.transaction(async (tx) => {
    // Matches only while the same nurse still holds the shift, so two cancels cannot both pass.
    const [reopened] = await tx
      .update(shifts)
      .set({ status: "open", claimedBy: null })
      .where(and(eq(shifts.id, id), eq(shifts.claimedBy, previousNurseId)))
      .returning({ id: shifts.id });
    if (!reopened) return false; // another cancel won after the read above; refused below, with its audit row (rule 33)

    await tx.insert(cancellations).values({ shiftId: id, reason, previousNurseId, agencyId: shift.agencyId, cancelledBy: user.id });
    await audit(
      { actorId: user.id, action: "shift.cancel", outcome: "ok", target: id, detail: { reason, previousNurseId } },
      tx,
    );
    toSend.push(...(await notifyShiftCancelled(tx, shift, reason, previousNurseId, user.id))); // logged (B8); never fails the cancel
    return true;
  });
  if (!cancelled) await deny(user, request, "Shift is not claimed", 409);
  sendAfterResponse(toSend); // after the answer is out, and only now that the cancel has committed
  reportAfterResponse(request, user, { name: "shift_cancelled", reason, agencyId: shift.agencyId });

  return json({ ...shift, status: "open", claimedBy: null, cancellation: { reason, previousNurseId } });
});

export { methodNotAllowed as DELETE, methodNotAllowed as GET, methodNotAllowed as PATCH, methodNotAllowed as PUT };
