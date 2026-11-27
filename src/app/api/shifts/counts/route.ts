import { requireUser } from "@/lib/auth";
import { withDateWindow } from "@/lib/date-window";
import { json, methodNotAllowed, readQuery, route } from "@/lib/http";
import { countShifts } from "@/lib/shift-counts";

const Query = withDateWindow({});

/** Counts across every agency. Any role may call it, since any role can list every shift (rule 38). `from` and `to` count the same window the list shows. */
export const GET = route(async (request) => {
  await requireUser(request);
  const { from, to } = readQuery(request, Query);
  return json(await countShifts(undefined, { from, to }));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
