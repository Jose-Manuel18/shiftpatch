import { requireUser } from "@/lib/auth";
import { HttpError, json, methodNotAllowed, route } from "@/lib/http";
import { findShift } from "@/lib/shifts";

// One shift, in the spec's shape: the same object the lists return, so a shift page can load on its own.
// Any signed-in role may read it, because any role may list every shift (AGENTS.md rule 38).
export const GET = route(async (request, context: { params: Promise<{ id: string }> }) => {
  await requireUser(request);
  const { id } = await context.params;
  const shift = await findShift(id);
  if (!shift) throw new HttpError(404, "Shift not found");
  return json(shift, 200, { "Cache-Control": "private, no-store" });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
