import { z } from "zod";
import { cancelReason } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { CANCELLATION_SORT_FIELDS, listCancellations } from "@/lib/cancellations";
import { json, methodNotAllowed, pageQuery, readQuery, route, searchQuery, sortQuery, totalHeader } from "@/lib/http";

const Query = z.object({
  ...pageQuery,
  ...searchQuery,
  ...sortQuery(CANCELLATION_SORT_FIELDS),
  shiftId: z.string().optional(),
  reason: z.enum(cancelReason.enumValues).optional(),
});

export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const query = readQuery(request, Query);

  // An agency sees cancellations of its own shifts, a nurse the ones from shifts they held. The admin sees all.
  const scope = user.role === "agency" ? { agencyId: user.id } : user.role === "nurse" ? { previousNurseId: user.id } : {};
  const { cancellations, total } = await listCancellations({ ...scope, ...query, limit: query.limit ?? 50 });
  return json({ cancellations }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
