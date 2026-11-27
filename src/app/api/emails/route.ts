import { requireUser } from "@/lib/auth";
import { emailQuery, listEmails } from "@/lib/emails";
import { json, methodNotAllowed, readQuery, route, totalHeader } from "@/lib/http";

/** The email log (B8): every notification built, with the status it ended in. Admin only. */
export const GET = route(async (request: Request) => {
  await requireUser(request, "admin");
  const query = readQuery(request, emailQuery);
  const { emails, total } = await listEmails({ ...query, limit: query.limit ?? 50 });
  return json({ emails }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
