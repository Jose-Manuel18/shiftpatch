import { count, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db/client";

/**
 * F20: the numbers beside a status filter in ONE query (`includeCounts=1` on our own lists), instead of one `limit=1` request
 * per value. `where` is the list's own conditions without the filter itself (search, scope, date window), so a number never
 * disagrees with the list under it. One row: `count(*)` for "all", then `count(*) filter (where column = value)` per value,
 * so the whole table is read once, through the same indexes as the list's own `X-Total-Count`.
 */
export async function countByValue<Value extends string>(
  table: PgTable,
  column: AnyPgColumn,
  values: readonly Value[],
  where: SQL | undefined,
): Promise<Record<"all" | Value, number>> {
  const columns: Record<string, SQL.Aliased<number> | ReturnType<typeof count>> = { all: count() };
  values.forEach((value, i) => {
    columns[`v${i}`] = sql<number>`count(*) filter (where ${column} = ${value})`.mapWith(Number).as(`v${i}`);
  });
  const [row] = (await db.select(columns).from(table).where(where)) as Record<string, number>[];
  const counts = { all: Number(row?.all ?? 0) } as Record<"all" | Value, number>;
  values.forEach((value, i) => {
    counts[value] = Number(row?.[`v${i}`] ?? 0);
  });
  return counts;
}
