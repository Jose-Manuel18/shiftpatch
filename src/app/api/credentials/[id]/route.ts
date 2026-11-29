import { and, eq } from "drizzle-orm";
import { credentials } from "@/db/schema";
import { deny, requireUser } from "@/lib/auth";
import { selectCredentials } from "@/lib/credentials";
import { HttpError, json, methodNotAllowed, route } from "@/lib/http";

// One credential, in the same shape the list returns (never the file bytes), so a credential page can load on its own.
// Outside the spec (AGENTS.md rule 36). The nurse it belongs to and the admin may read it; an agency may not (rule 31: the
// document is private). Same lookup as the file route: a nurse asks for "this id AND this nurse", so an id that is not theirs
// and an id that does not exist both answer 403 (rule 54). The admin may read any, so an unknown id is 404.
export const GET = route(async (request, context: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(request, "nurse", "admin");
  const { id } = await context.params;

  const [credential] = await selectCredentials().where(
    user.role === "nurse" ? and(eq(credentials.id, id), eq(credentials.nurseId, user.id)) : eq(credentials.id, id),
  );
  if (!credential) {
    if (user.role === "nurse") await deny(user, request);
    throw new HttpError(404, "Credential not found");
  }
  return json(credential, 200, { "Cache-Control": "private, no-store" });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
