import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { deny, requireUser } from "@/lib/auth";
import { withDateWindow } from "@/lib/date-window";
import {
  HttpError,
  json,
  methodNotAllowed,
  pageQuery,
  readQuery,
  route,
  searchQuery,
  sortQuery,
  totalHeader,
} from "@/lib/http";
import { listShifts, SHIFT_SORT_FIELDS } from "@/lib/shifts";

const Query = withDateWindow({
  status: z.enum(["open", "filled"]).optional(),
  // F20: one role, any case. Empty means none, like an empty `q`.
  role: z
    .string()
    .trim()
    .max(20, "must be at most 20 characters")
    .optional()
    .transform((value) => value || undefined),
  ...searchQuery,
  ...sortQuery(SHIFT_SORT_FIELDS),
  ...pageQuery,
});

/** An agency sees only its own shifts. The admin sees any agency's (AGENTS.md rule 27). */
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

  // F20: inside its own list an agency may find a shift by its nurse's name: it sees the names of its own shifts' nurses.
  const { shifts, total } = await listShifts({ ...readQuery(request, Query), agencyId, nurseNames: true });
  return json({ agencyId, shifts }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
