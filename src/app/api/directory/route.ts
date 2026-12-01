import { z } from "zod";
import { userRole } from "@/db/schema";
import { deny, requireUser } from "@/lib/auth";
import { listDirectory } from "@/lib/directory";
import { HttpError, includeCountsQuery, json, methodNotAllowed, pageQuery, readQuery, route, searchQuery, totalHeader } from "@/lib/http";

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
  // F20: `browse=1` pages through everyone, with no `ids` and no `q` (the admin's People list, admin only).
  browse: z
    .enum(["0", "1", "true", "false", ""])
    .optional()
    .transform((value) => value === "1" || value === "true"),
  ...includeCountsQuery,
});

// Names for the ids the spec's shapes carry (`claimedBy`, `previousNurseId`, `cancelledBy`), and the quick jump's search for people.
// Each caller sees only the people `listDirectory` allows, and the rest are left out, as if they did not exist.
export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const { ids, q, role, limit, offset, browse, includeCounts } = readQuery(request, Query);
  // F20: browsing everyone is the admin's People list. For anyone else it would walk 20,000 people through the visibility probes
  // to find the few they may see, so it is refused like any other role check (rule 25), with its audit row.
  if (browse && user.role !== "admin") await deny(user, request);
  if (ids && q) throw new HttpError(400, "Give either ids or q, not both");
  if (ids && browse) throw new HttpError(400, "Give either ids or browse, not both");
  if (!ids && !q && !browse) throw new HttpError(400, "Give either ids or q");

  // With ids, the default page holds all of them (at most 100). With q or browse, it is 50, like the other lists.
  // `includeCounts` is for browsing only (the People list's role filter), so the other two answers stay as they were.
  const { people, total, counts } = await listDirectory(user, { ids, q, role, limit: limit ?? (ids ? 100 : 50), offset, withCounts: browse && includeCounts });
  // Browsing answers its total in the body too, for the People list's "showing X of N". The other two answers are unchanged.
  return json(browse ? (counts ? { people, total, counts } : { people, total }) : { people }, 200, { ...totalHeader(total), "Cache-Control": "private, no-store" });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
