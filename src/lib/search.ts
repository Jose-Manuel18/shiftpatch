import { ilike, inArray, sql, type SQL } from "drizzle-orm";
import { union, type AnyPgColumn, type PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db/client";
import { escapeLike } from "./http";
import { userIdsNamed } from "./users";

/** What a list searches (`q`): the table, its primary key, and the columns `q` looks in. */
type SearchFields = {
  table: PgTable;
  /** The table's primary key. The search answers with the ids of the matching rows. */
  key: AnyPgColumn;
  /** Text columns matched with "contains, any case". Each one wants a trigram index. */
  text?: AnyPgColumn[];
  /** Columns that point at `users.id`, matched by the user's name. Each one wants a btree index. */
  userNames?: AnyPgColumn[];
};

/**
 * Case-insensitive "contains" on the fields a list searches, as the ids of the matching rows (B12). Every field finds
 * its own matching ids with its own index, and the ids are combined with `UNION`:
 *
 *   key = any(array(select key from t where colA ilike $p
 *                   union select key from t where colB ilike $p
 *                   union select key from t where fk in (select id from users where name ilike $p)))
 *
 * Each branch is a bitmap scan on a trigram index (or on the foreign key's btree index), and the outer query then
 * reads only the matched rows by primary key. One `OR` over all of the fields, as before, cannot use any of those
 * indexes, so a search that matched little walked the whole ordered index.
 *
 * Why `= any(array(...))` and not `key IN (...)`: with `IN`, Postgres turns the sub-select into a join, and for a
 * sparse search it priced the lookups by primary key above a Seq Scan of the table (random page cost 4), so it read
 * every row. With `any(array(...))` the length is unknown, Postgres assumes a short list and plans the key lookup.
 * A search that matches a lot reads about that many rows, which `X-Total-Count` needs anyway.
 *
 * With no `q` there is no condition at all, so the list answers exactly as it did before search existed.
 * The pattern escapes `\`, `%` and `_`.
 */
export function search(q: string | undefined, { table, key, text = [], userNames = [] }: SearchFields): SQL | undefined {
  if (!q) return undefined;
  const like = `%${escapeLike(q)}%`;
  const ids = () => db.select({ id: key }).from(table);
  const [first, second, ...rest] = [
    ...text.map((column) => ids().where(ilike(column, like))),
    ...userNames.map((column) => ids().where(inArray(column, userIdsNamed(like)))),
  ];
  return sql`${key} = any(array(${second ? union(first, second, ...rest) : first}))`;
}
