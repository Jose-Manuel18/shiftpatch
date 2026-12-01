import { requireUser } from "@/lib/auth";
import { emailConfig, modeOf } from "@/lib/email/delivery";
import { emailQuery, listEmails } from "@/lib/emails";
import { json, methodNotAllowed, readQuery, route, totalHeader } from "@/lib/http";

/** The email log (B8): every notification built, with what became of it. Admin only. */
export const GET = route(async (request: Request) => {
  await requireUser(request, "admin");
  const { includeCounts, ...query } = readQuery(request, emailQuery);
  const { emails, total, counts } = await listEmails({ ...query, withCounts: includeCounts, limit: query.limit ?? 50 });
  // `mode` (log-only, demo-inbox or live) lets the screen say which one is on. It never carries an address or a key.
  const mode = modeOf(emailConfig());
  return json(counts ? { emails, mode, counts } : { emails, mode }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
