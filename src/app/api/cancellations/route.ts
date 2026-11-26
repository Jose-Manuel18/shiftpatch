import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { cancelReason, cancellations, shifts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { json, methodNotAllowed, pageQuery, readQuery, route, totalHeader } from "@/lib/http";

const Query = z.object({
  ...pageQuery,
  shiftId: z.string().optional(),
  reason: z.enum(cancelReason.enumValues).optional(),
});

export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const query = readQuery(request, Query);

  const conditions: SQL[] = [];
  if (user.role === "agency") conditions.push(eq(shifts.agencyId, user.id));
  if (user.role === "nurse") conditions.push(eq(cancellations.previousNurseId, user.id));
  if (query.shiftId) conditions.push(eq(cancellations.shiftId, query.shiftId));
  if (query.reason) conditions.push(eq(cancellations.reason, query.reason));
  const where = and(...conditions);

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: cancellations.id,
        shiftId: cancellations.shiftId,
        reason: cancellations.reason,
        previousNurseId: cancellations.previousNurseId,
        cancelledBy: cancellations.cancelledBy,
        createdAt: cancellations.createdAt,
      })
      .from(cancellations)
      .innerJoin(shifts, eq(shifts.id, cancellations.shiftId))
      .where(where)
      .orderBy(desc(cancellations.createdAt), desc(cancellations.id))
      .limit(query.limit ?? 50)
      .offset(query.offset),
    db.select({ total: count() }).from(cancellations).innerJoin(shifts, eq(shifts.id, cancellations.shiftId)).where(where),
  ]);
  return json({ cancellations: rows }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
