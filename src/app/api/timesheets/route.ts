import { requireUser } from "@/lib/auth";
import { json, methodNotAllowed, readQuery, route, totalHeader } from "@/lib/http";
import { listTimesheets, timesheetQuery, timesheetScope } from "@/lib/timesheets";

export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const query = readQuery(request, timesheetQuery);
  const { timesheets, total } = await listTimesheets({
    ...timesheetScope(user, query),
    from: query.from,
    to: query.to,
    q: query.q,
    sort: query.sort,
    limit: query.limit ?? 50,
    offset: query.offset,
  });
  return json({ timesheets }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
