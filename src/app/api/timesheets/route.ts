import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { json, methodNotAllowed, pageQuery, readQuery, route, searchQuery, sortQuery, totalHeader } from "@/lib/http";
import { listTimesheets, TIMESHEET_SORT_FIELDS } from "@/lib/timesheets";

const Query = z.object({
  ...pageQuery,
  ...searchQuery,
  ...sortQuery(TIMESHEET_SORT_FIELDS),
  nurseId: z.string().optional(),
  agencyId: z.string().optional(),
});

export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const query = readQuery(request, Query);

  // A nurse or an agency only ever sees their own rows. Only the admin can filter by nurse or agency.
  const scope =
    user.role === "nurse"
      ? { nurseId: user.id }
      : user.role === "agency"
        ? { agencyId: user.id }
        : { nurseId: query.nurseId, agencyId: query.agencyId };
  const { timesheets, total } = await listTimesheets({
    ...scope,
    q: query.q,
    sort: query.sort,
    limit: query.limit ?? 50,
    offset: query.offset,
  });
  return json({ timesheets }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
