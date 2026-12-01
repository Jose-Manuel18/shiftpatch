import { z } from "zod";
import { cancelReason } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { CANCELLATION_SORT_FIELDS, listCancellations } from "@/lib/cancellations";
import { withInstantWindow } from "@/lib/date-window";
import { json, methodNotAllowed, pageQuery, readQuery, route, searchQuery, sortQuery, totalHeader } from "@/lib/http";

const Query = withInstantWindow({
  ...pageQuery,
  ...searchQuery,
  ...sortQuery(CANCELLATION_SORT_FIELDS),
  // One id, or a comma list of up to 100 (one page of shifts), so the admin table can mark every shift
  // reopened by a cancel with one call (PENDING.md item 3).
  shiftId: z
    .string()
    .optional()
    .transform((value) => value?.split(",").map((id) => id.trim()).filter(Boolean))
    .refine((ids) => !ids || ids.length <= 100, "must list at most 100 ids"),
  reason: z.enum(cancelReason.enumValues).optional(),
});

export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const { shiftId: shiftIds, ...query } = readQuery(request, Query);

  // An agency sees cancellations of its own shifts, a nurse the ones from shifts they held. The admin sees all.
  const scope = user.role === "agency" ? { agencyId: user.id } : user.role === "nurse" ? { previousNurseId: user.id } : {};
  const { cancellations, total } = await listCancellations({ ...scope, ...query, shiftIds, limit: query.limit ?? 50 });
  return json({ cancellations }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
