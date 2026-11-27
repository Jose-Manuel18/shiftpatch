import { z } from "zod";
import { userRole } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { listDirectory } from "@/lib/directory";
import { HttpError, json, methodNotAllowed, pageQuery, readQuery, route, searchQuery, totalHeader } from "@/lib/http";

const Query = z.object({
  ...pageQuery,
  ...searchQuery,
  // A comma list of up to 100 ids (one page of rows), like `shiftId` on /api/cancellations. Duplicates and blanks are dropped.
  ids: z
    .string()
    .optional()
    .transform((value) => value?.split(",").map((id) => id.trim()).filter(Boolean))
    .refine((ids) => !ids || ids.length <= 100, "must list at most 100 ids")
    .transform((ids) => (ids?.length ? [...new Set(ids)] : undefined)),
  role: z.enum(userRole.enumValues).optional(),
});

// Names for the ids the spec's shapes carry (`claimedBy`, `previousNurseId`, `cancelledBy`), and the quick jump's search for people.
// Each caller sees only the people `listDirectory` allows, and the rest are left out, as if they did not exist.
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const { ids, q, role, limit, offset } = readQuery(request, Query);
  if (ids && q) throw new HttpError(400, "Give either ids or q, not both");
  if (!ids && !q) throw new HttpError(400, "Give either ids or q");

  // With ids, the default page holds all of them (at most 100). With q, it is 50, like the other lists.
  const { people, total } = await listDirectory(user, { ids, q, role, limit: limit ?? (ids ? 100 : 50), offset });
  return json({ people }, 200, { ...totalHeader(total), "Cache-Control": "private, no-store" });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
