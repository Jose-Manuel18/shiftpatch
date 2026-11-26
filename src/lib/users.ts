import { and, eq, ilike } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";

/**
 * The ids of the users whose name matches an ILIKE pattern, as a sub-select. A list matches a name
 * with `column IN (this)`, so Postgres can use the trigram index on `users.name` first.
 */
export const userIdsNamed = (like: string) => db.select({ id: users.id }).from(users).where(ilike(users.name, like));

/** The user with this id, as a sub-select, only if the name matches (B13: a name branch whose column is the scope column). */
export const userNamed = (id: string, like: string) =>
  db.select({ id: users.id }).from(users).where(and(eq(users.id, id), ilike(users.name, like)));
