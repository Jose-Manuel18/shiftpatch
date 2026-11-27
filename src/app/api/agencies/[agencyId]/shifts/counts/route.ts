import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { deny, requireUser } from "@/lib/auth";
import { HttpError, json, methodNotAllowed, route } from "@/lib/http";
import { countShifts } from "@/lib/shift-counts";

/** One agency's counts. Same permissions as that agency's shift list (AGENTS.md rule 27). */
export const GET = route(async (request, context: { params: Promise<{ agencyId: string }> }) => {
  const user = await requireUser(request, "agency", "admin");
  const { agencyId } = await context.params;

  // Checked before looking the agency up, so an agency cannot probe which other ids exist.
  if (user.role === "agency" && user.id !== agencyId) await deny(user, request);

  const [agency] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, agencyId), eq(users.role, "agency")))
    .limit(1);
  if (!agency) throw new HttpError(404, "Agency not found");

  return json({ agencyId, ...(await countShifts(agencyId)) });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
