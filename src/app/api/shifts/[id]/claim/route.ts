import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { shifts } from "@/db/schema";
import { audit } from "@/lib/audit";
import { deny, requireUser } from "@/lib/auth";
import { hasValidCredential } from "@/lib/credentials";
import { HttpError, json, methodNotAllowed, route } from "@/lib/http";
import { findShift } from "@/lib/shifts";

// Postgres error code for a broken exclusion constraint: here, shifts_no_overlap_per_nurse.
const EXCLUSION_VIOLATION = "23P01";

const isOverlap = (error: unknown) =>
  error instanceof Error && error.cause instanceof Error && "code" in error.cause && error.cause.code === EXCLUSION_VIOLATION;

/** Claim checks run in the order of AGENTS.md rule 24: credential (403), still open (409), overlap (409). */
export const POST = route(async (request, context: { params: Promise<{ id: string }> }) => {
  const nurse = await requireUser(request, "nurse");
  const { id } = await context.params;

  if (!(await hasValidCredential(nurse.id))) await deny(nurse, request, "Credential expired, cannot claim shift");

  // One statement decides the winner: it only matches while the shift is still open (rule 28).
  // The database refuses the update if the shift overlaps one this nurse already holds (rule 23).
  const [claimed] = await db
    .update(shifts)
    .set({ status: "filled", claimedBy: nurse.id })
    .where(and(eq(shifts.id, id), eq(shifts.status, "open")))
    .returning({ id: shifts.id })
    .catch((error: unknown) => {
      if (isOverlap(error)) return deny(nurse, request, "Shift overlaps with a shift you already hold", 409);
      throw error;
    });

  const shift = await findShift(id);
  if (!shift) throw new HttpError(404, "Shift not found");
  if (!claimed) await deny(nurse, request, "Shift is no longer open", 409);

  await audit({ actorId: nurse.id, action: "shift.claim", outcome: "ok", target: id });
  return json(shift);
});

export { methodNotAllowed as DELETE, methodNotAllowed as GET, methodNotAllowed as PATCH, methodNotAllowed as PUT };
