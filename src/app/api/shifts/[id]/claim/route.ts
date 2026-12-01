import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { shifts } from "@/db/schema";
import { reportAfterResponse } from "@/lib/analytics/server";
import { audit } from "@/lib/audit";
import { deny, requireUser } from "@/lib/auth";
import { hasValidCredential } from "@/lib/credentials";
import { notifyShiftClaimed } from "@/lib/email/notify";
import { sendAfterResponse, type PendingSend } from "@/lib/email/send";
import { HttpError, json, methodNotAllowed, pgErrorCode, route } from "@/lib/http";
import { findShift, notDeleted } from "@/lib/shifts";

// Postgres error code for a broken exclusion constraint: here, shifts_no_overlap_per_nurse.
const EXCLUSION_VIOLATION = "23P01";

/** Claim checks run in the order of AGENTS.md rule 24: credential (403), still open (409), overlap (409). */
export const POST = route(async (request, context: { params: Promise<{ id: string }> }) => {
  const nurse = await requireUser(request, "nurse");
  const { id } = await context.params;
  let agencyId: string | undefined; // known once the shift is found, so a refusal can carry its agency group

  try {
    const shift = await findShift(id);
    if (!shift) throw new HttpError(404, "Shift not found");
    agencyId = shift.agencyId;

    if (!(await hasValidCredential(nurse.id, shift.date))) {
      await deny(nurse, request, "Credential expired, cannot claim shift");
    }

    // One statement decides the winner: it only matches while the shift is still open (rule 28).
    // The database refuses it if the shift overlaps one this nurse already holds (rule 23).
    // The audit row and the email log rows commit with the claim, or not at all.
    const toSend: PendingSend[] = [];
    const claimed = await db
      .transaction(async (tx) => {
        const [row] = await tx
          .update(shifts)
          .set({ status: "filled", claimedBy: nurse.id })
          .where(and(eq(shifts.id, id), eq(shifts.status, "open"), notDeleted))
          .returning({ id: shifts.id });
        if (row) {
          await audit({ actorId: nurse.id, action: "shift.claim", outcome: "ok", target: id }, tx);
          toSend.push(...(await notifyShiftClaimed(tx, shift, nurse.id))); // logged (B8); never fails the claim
        }
        return row !== undefined;
      })
      .catch((error: unknown) => {
        if (pgErrorCode(error) === EXCLUSION_VIOLATION) {
          return deny(nurse, request, "Shift overlaps with a shift you already hold", 409);
        }
        throw error;
      });
    if (!claimed) await deny(nurse, request, "Shift is no longer open", 409);
    sendAfterResponse(toSend); // after the answer is out, and only now that the claim has committed
    reportAfterResponse(request, nurse, { name: "shift_claimed", agencyId: shift.agencyId });

    // Built from the row read above, not read again: a later cancel must not change this answer.
    return json({ ...shift, status: "filled", claimedBy: nurse.id });
  } catch (error) {
    // A refused claim is reported with its status only (README, "Analytics"). The error itself goes on unchanged.
    if (error instanceof HttpError) reportAfterResponse(request, nurse, { name: "claim_refused", status: error.status, agencyId });
    throw error;
  }
});

export { methodNotAllowed as DELETE, methodNotAllowed as GET, methodNotAllowed as PATCH, methodNotAllowed as PUT };
