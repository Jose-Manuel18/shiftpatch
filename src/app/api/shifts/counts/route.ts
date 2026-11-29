import { requireUser } from "@/lib/auth";
import { withDateWindow } from "@/lib/date-window";
import { json, methodNotAllowed, readQuery, route } from "@/lib/http";
import { countShifts } from "@/lib/shift-counts";

const Query = withDateWindow({});

/**
 * Counts what `GET /api/shifts` lists for the caller: every agency for a nurse or the admin, only its own for an agency (rule 38).
 * `from` and `to` count the same window the list shows.
 */
export const GET = route(async (request) => {
  const user = await requireUser(request);
  const { from, to } = readQuery(request, Query);
  return json(await countShifts(user.role === "agency" ? user.id : undefined, { from, to }));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
