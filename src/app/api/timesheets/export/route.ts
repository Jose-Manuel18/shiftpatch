import { requireUser } from "@/lib/auth";
import { auditExport, CSV_BATCH_SIZE, csvResponse } from "@/lib/csv";
import { methodNotAllowed, readQuery, route } from "@/lib/http";
import { listTimesheets, timesheetQuery, timesheetScope } from "@/lib/timesheets";

const COLUMNS = ["shiftId", "date", "startTime", "endTime", "hours", "role", "nurseId", "nurseName", "agencyId", "agencyName"] as const;

/** The timesheets as a CSV file: same scope, filters, `q` and `sort` as the list, every matching row, no paging. */
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  // `limit` and `offset` are read by the shared query but ignored: an export is every matching row.
  const { q, sort, nurseId, agencyId, from, to } = readQuery(request, timesheetQuery);
  const query = { q, sort, nurseId, agencyId, from, to };
  const filter = { ...timesheetScope(user, query), q, sort, from, to };

  const first = await listTimesheets({ ...filter, limit: CSV_BATCH_SIZE });
  return csvResponse({
    name: "timesheets",
    columns: COLUMNS,
    first: { rows: first.timesheets, total: first.total },
    // F20: on the default order (date, start, id) each batch starts after the last row sent (keyset); sorted another way, by offset.
    next: async (offset, last) =>
      (
        await listTimesheets(
          sort
            ? { ...filter, limit: CSV_BATCH_SIZE, offset, countTotal: false }
            : { ...filter, limit: CSV_BATCH_SIZE, after: { date: last.date, startTime: last.startTime, shiftId: last.shiftId }, countTotal: false },
        )
      ).timesheets,
    done: auditExport(user.id, "timesheets.export", query),
  });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
