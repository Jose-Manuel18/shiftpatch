import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { auditLog, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { json, methodNotAllowed, pageQuery, readQuery, route, totalHeader } from "@/lib/http";

const Query = z.object({
  ...pageQuery,
  actorId: z.string().optional(),
  outcome: z.enum(["ok", "denied"]).optional(),
});

export const GET = route(async (request: Request) => {
  await requireUser(request, "admin");
  const query = readQuery(request, Query);

  const conditions: SQL[] = [];
  if (query.actorId) conditions.push(eq(auditLog.actorId, query.actorId));
  if (query.outcome) conditions.push(eq(auditLog.outcome, query.outcome));
  const where = and(...conditions);

  const [entries, [{ total }]] = await Promise.all([
    db
      .select({
        id: auditLog.id,
        createdAt: auditLog.createdAt,
        actorId: auditLog.actorId,
        actorName: users.name,
        action: auditLog.action,
        outcome: auditLog.outcome,
        target: auditLog.target,
        detail: auditLog.detail,
      })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.actorId))
      .where(where)
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(query.limit ?? 50)
      .offset(query.offset),
    db.select({ total: count() }).from(auditLog).where(where),
  ]);
  return json({ entries }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
