import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { AUDIT_SORT_FIELDS, listAuditLog } from "@/lib/audit";
import { json, methodNotAllowed, pageQuery, readQuery, route, searchQuery, sortQuery, totalHeader } from "@/lib/http";

const Query = z.object({
  ...pageQuery,
  ...searchQuery,
  ...sortQuery(AUDIT_SORT_FIELDS),
  actorId: z.string().optional(),
  outcome: z.enum(["ok", "denied"]).optional(),
});

export const GET = route(async (request: Request) => {
  await requireUser(request, "admin");
  const query = readQuery(request, Query);
  const { entries, total } = await listAuditLog({ ...query, limit: query.limit ?? 50 });
  return json({ entries }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
