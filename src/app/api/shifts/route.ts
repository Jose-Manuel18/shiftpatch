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
  // F20: one role, any case. Empty means none, like an empty `q`.
  role: z
    .string()
    .trim()
    .max(20, "must be at most 20 characters")
    .optional()
    .transform((value) => value || undefined),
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

export const GET = route(async (request) => {
  const user = await requireUser(request);
  // F20: only the admin's search finds a shift by the name of the nurse who holds it (see `nurseNames`).
  const { shifts: list, total } = await listShifts({ ...readQuery(request, Query), nurseNames: user.role === "admin" });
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
