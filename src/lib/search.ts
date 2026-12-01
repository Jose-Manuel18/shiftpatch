import { and, eq, ilike, sql, type SQL } from "drizzle-orm";
import { union, type AnyPgColumn, type PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db/client";
import { escapeLike } from "./http";
import { userIdsNamed, userNamed } from "./users";

/** What a list searches (`q`): the table, its primary key, and the columns `q` looks in. */
type SearchFields = {
  table: PgTable;
  /** The table's primary key. The search answers with the ids of the matching rows. */
  key: AnyPgColumn;
  /** Text columns matched with "contains, any case". Each one wants a trigram index. */
  text?: AnyPgColumn[];
  /** Columns that point at `users.id`, matched by the user's name. Each one wants a btree index. */
  userNames?: AnyPgColumn[];
  /**
   * The scope the list already applies (`column = value`), repeated inside every branch (B13). A value that is `undefined`
   * is skipped, so the admin's unscoped view sends exactly the query it sent before.
   */
  scope?: ScopeCondition[];
};

/** One `column = value` the list is already scoped by: an agency, a nurse. */
export type ScopeCondition = [column: AnyPgColumn, value: string | undefined];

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
 * Inside a small scope (B13): a search for text that many rows outside the scope match, such as `lpn` inside an agency
 * that has no LPN shifts, used to read every match of the whole table and drop the ones outside the scope afterwards.
 * So each branch repeats the scope, and a composite `btree_gin` index (scope column, trigram of the text column,
 * migration 0006) answers "this scope and this text" in one probe:
 *
 *   key = any(array(select key from t where scope = $v and colA ilike $p
 *                   union select key from t where scope = $v and fk = any(array(select id from users where name ilike $p))))
 *
 * A name branch keeps `= any(array(...))` for the same reason as above. With no scope the branches are as before.
 *
 * With no `q` there is no condition at all, so the list answers exactly as it did before search existed.
 * The pattern escapes `\`, `%` and `_`.
 */
export function search(q: string | undefined, { table, key, text = [], userNames = [], scope = [] }: SearchFields): SQL | undefined {
  if (!q) return undefined;
  const like = `%${escapeLike(q)}%`;
  const scopes = scope.filter((condition): condition is [AnyPgColumn, string] => condition[1] !== undefined);
  const scoped = scopes.map(([column, value]) => eq(column, value));
  // When the branch's own column is the scope column, `column = v and column ilike p` is `v ilike p`, a condition with no
  // column in it. Postgres checks it once, before the scan (a One-Time Filter), so a scope that does not match reads no rows.
  // Written against the column instead, it walks every row of the scope to throw them all away.
  const valueOf = (column: AnyPgColumn) => scopes.find(([scopeColumn]) => scopeColumn === column)?.[1];
  const ids = () => db.select({ id: key }).from(table);
  const [first, second, ...rest] = [
    ...text.map((column) => {
      const own = valueOf(column);
      return ids().where(and(...scoped, own === undefined ? ilike(column, like) : sql`${own}::text ilike ${like}`));
    }),
    ...userNames.map((column) => {
      const own = valueOf(column);
      if (own !== undefined) return ids().where(and(...scoped, sql`exists (${userNamed(own, like)})`));
      // F20: `= any(array(...))` with no scope too. With `IN`, a name that many people share (`Nurse 1` matches 1,111 nurses)
      // turned into a hash join over a Seq Scan of the whole table; as an array, each id is a probe of the column's btree index.
      return ids().where(and(...scoped, sql`${column} = any(array(${userIdsNamed(like)}))`));
    }),
  ];
  return sql`${key} = any(array(${second ? union(first, second, ...rest) : first}))`;
}
