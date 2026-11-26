import { alias } from "drizzle-orm/pg-core";
import { and, count, eq, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { shifts, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/credentials";
import { json, methodNotAllowed, pageQuery, readQuery, route, totalHeader } from "@/lib/http";

const Query = z.object({ ...pageQuery, nurseId: z.string().optional(), agencyId: z.string().optional() });

const nurse = alias(users, "nurse");
const agency = alias(users, "agency");

export const GET = route(async (request: Request) => {
  const user = await requireUser(request);
  const query = readQuery(request, Query);

  const conditions: SQL[] = [eq(shifts.status, "filled"), lte(shifts.date, today())];
  if (user.role === "nurse") conditions.push(eq(shifts.claimedBy, user.id));
  else if (user.role === "agency") conditions.push(eq(shifts.agencyId, user.id));
  else {
    if (query.nurseId) conditions.push(eq(shifts.claimedBy, query.nurseId));
    if (query.agencyId) conditions.push(eq(shifts.agencyId, query.agencyId));
  }
  const where = and(...conditions);

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        shiftId: shifts.id,
        date: shifts.date,
        startTime: shifts.startTime,
        endTime: shifts.endTime,
        // `during` exists only in SQL (migration 0001), so it handles night shifts for us.
        hours: sql<number>`extract(epoch from upper("shifts"."during") - lower("shifts"."during")) / 3600.0`.mapWith(Number),
        role: shifts.role,
        nurseId: nurse.id,
        nurseName: nurse.name,
        agencyId: agency.id,
        agencyName: agency.name,
      })
      .from(shifts)
      .innerJoin(nurse, eq(nurse.id, shifts.claimedBy))
      .innerJoin(agency, eq(agency.id, shifts.agencyId))
      .where(where)
      .orderBy(shifts.date, shifts.startTime, shifts.id)
      .limit(query.limit ?? 50)
      .offset(query.offset),
    db.select({ total: count() }).from(shifts).where(where),
  ]);

  const timesheets = rows.map((row) => ({ ...row, startTime: row.startTime.slice(0, 5), endTime: row.endTime.slice(0, 5) }));
  return json({ timesheets }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
