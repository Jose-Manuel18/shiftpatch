import { z } from "zod";
import { db } from "@/db/client";
import { shifts } from "@/db/schema";
import { reportAfterResponse } from "@/lib/analytics/server";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { withDateWindow } from "@/lib/date-window";
import {
  HttpError,
  json,
  methodNotAllowed,
  pageQuery,
  readBody,
  readQuery,
  route,
  searchQuery,
  sortQuery,
  totalHeader,
} from "@/lib/http";
import { findShift, listShifts, SHIFT_SORT_FIELDS } from "@/lib/shifts";

const Query = withDateWindow({
  status: z.enum(["open", "filled"]).optional(),
  claimedBy: z.string().max(64).optional(),
  ...searchQuery,
  ...sortQuery(SHIFT_SORT_FIELDS),
  ...pageQuery,
});

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "must be a 24-hour time like 19:00");

// No "end after start" and no "date in the future" checks, on purpose: AGENTS.md rules 19 and 20.
const NewShift = z.object({
  // The spec lists no allowed roles (its data uses RN and LPN), so any short role name passes.
  role: z.string().regex(/^[A-Za-z][A-Za-z0-9 -]{0,19}$/, "must be a short role name like RN"),
  date: z.iso.date(),
  startTime: time,
  endTime: time,
});

/**
 * The nurse's marketplace (spec route 2): a nurse and the admin see every agency's shifts. An agency sees only its own, in the same
 * answer shape, whatever it filters or searches (AGENTS.md rule 38, owner decision 2026-11-29).
 */
export const GET = route(async (request) => {
  const user = await requireUser(request);
  const scope = user.role === "agency" ? { agencyId: user.id } : {};
  const { shifts: list, total } = await listShifts({ ...readQuery(request, Query), ...scope });
  return json({ shifts: list }, 200, totalHeader(total));
});

export const POST = route(async (request) => {
  const agency = await requireUser(request, "agency");
  const input = await readBody(request, NewShift);

  // The agency always comes from the token, never from the body (rule 11).
  const id = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(shifts)
      .values({ ...input, agencyId: agency.id })
      .returning({ id: shifts.id });
    await audit({ actorId: agency.id, action: "shift.post", outcome: "ok", target: created.id }, tx);
    return created.id;
  });

  reportAfterResponse(request, agency, { name: "shift_posted" }); // only now that the shift is saved
  const shift = await findShift(id);
  if (!shift) throw new HttpError(500, "Internal server error");
  return json(shift, 201);
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as PUT };
