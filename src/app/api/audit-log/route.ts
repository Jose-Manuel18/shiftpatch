import { requireUser } from "@/lib/auth";
import { auditListQuery, listAuditLog } from "@/lib/audit-log";
import { json, methodNotAllowed, readQuery, route, totalHeader } from "@/lib/http";

export const GET = route(async (request: Request) => {
  await requireUser(request, "admin");
  const { includeCounts, ...query } = readQuery(request, auditListQuery);
  const { entries, total, counts } = await listAuditLog({ ...query, withCounts: includeCounts, limit: query.limit ?? 50 });
  return json(counts ? { entries, counts } : { entries }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
