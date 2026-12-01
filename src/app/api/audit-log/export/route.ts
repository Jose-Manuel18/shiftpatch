import { auditQuery, listAuditLog } from "@/lib/audit-log";
import { requireUser } from "@/lib/auth";
import { auditExport, CSV_BATCH_SIZE, csvResponse } from "@/lib/csv";
import { methodNotAllowed, readQuery, route } from "@/lib/http";

const COLUMNS = ["id", "createdAt", "actorId", "actorName", "action", "outcome", "target", "detail"] as const;

/** The audit log as a CSV file: same filters, `q` and `sort` as the list, every matching row, no paging. Admin only. */
export const GET = route(async (request: Request) => {
  const user = await requireUser(request, "admin");
  // `limit` and `offset` are read by the shared query but ignored: an export is every matching row.
  const { q, sort, actorId, outcome, action, from, to, tz } = readQuery(request, auditQuery);
  const filter = { q, sort, actorId, outcome, action, from, to, tz };

  const first = await listAuditLog({ ...filter, limit: CSV_BATCH_SIZE });
  return csvResponse({
    name: "audit-log",
    columns: COLUMNS,
    first: { rows: first.entries, total: first.total },
    // F20: on the default order (newest first) each batch starts after the last row sent (keyset); sorted another way, by offset.
    next: async (offset, last) =>
      (
        await listAuditLog(
          sort
            ? { ...filter, limit: CSV_BATCH_SIZE, offset, countTotal: false }
            : { ...filter, limit: CSV_BATCH_SIZE, after: { id: last.id }, countTotal: false },
        )
      ).entries,
    done: auditExport(user.id, "audit-log.export", filter),
  });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
