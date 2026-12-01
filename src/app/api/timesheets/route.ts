import { requireUser } from "@/lib/auth";
import { json, methodNotAllowed, readQuery, route, totalHeader } from "@/lib/http";
import { listTimesheets, timesheetQuery, timesheetScope } from "@/lib/timesheets";

export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const query = readQuery(request, timesheetQuery);
  const { timesheets, total, hours } = await listTimesheets({
    ...timesheetScope(user, query),
    from: query.from,
    to: query.to,
    q: query.q,
    sort: query.sort,
    limit: query.limit ?? 50,
    offset: query.offset,
  });
  // F20: `X-Total-Hours` is the hours of every matching line, not only this page, so the bar can say "84.5 h total". The JSON is unchanged.
  return json({ timesheets }, 200, { ...totalHeader(total), "X-Total-Hours": String(hours) });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
