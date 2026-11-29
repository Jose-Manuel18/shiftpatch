import { deny, requireUser } from "@/lib/auth";
import { HttpError, json, methodNotAllowed, route } from "@/lib/http";
import { findShift } from "@/lib/shifts";

// One shift, in the spec's shape: the same object the lists return, so a shift page can load on its own.
// A nurse and the admin may read any shift. An agency only its own: another agency's is a 403 (AGENTS.md rules 25, 27 and 38),
// after the 404, as the cancel route does.
export const GET = route(async (request, context: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(request);
  const { id } = await context.params;
  const shift = await findShift(id);
  if (!shift) throw new HttpError(404, "Shift not found");
  if (user.role === "agency" && shift.agencyId !== user.id) await deny(user, request);
  return json(shift, 200, { "Cache-Control": "private, no-store" });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
