import { requireUser } from "@/lib/auth";
import { json, methodNotAllowed, route } from "@/lib/http";

// Who the token belongs to, so the screens can restore the session after a page reload.
// Answered from the token alone: no route renames or deletes users, so it cannot go stale.
export const GET = route(async (request) => {
  const { id, name, role } = await requireUser(request);
  return json({ id, name, role }, 200, { "Cache-Control": "private, no-store" });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
