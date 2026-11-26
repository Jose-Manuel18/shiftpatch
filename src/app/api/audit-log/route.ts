import { requireUser } from "@/lib/auth";
import { auditQuery, listAuditLog } from "@/lib/audit-log";
import { json, methodNotAllowed, readQuery, route, totalHeader } from "@/lib/http";

export const GET = route(async (request: Request) => {
  await requireUser(request, "admin");
  const query = readQuery(request, auditQuery);
  const { entries, total } = await listAuditLog({ ...query, limit: query.limit ?? 50 });
  return json({ entries }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
