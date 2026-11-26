import { requireUser } from "@/lib/auth";
import { json, methodNotAllowed, route } from "@/lib/http";
import { countShifts } from "@/lib/shift-counts";

/** Counts across every agency. Any role may call it, since any role can list every shift (rule 38). */
export const GET = route(async (request) => {
  await requireUser(request);
  return json(await countShifts());
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
