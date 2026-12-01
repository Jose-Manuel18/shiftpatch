// One page of one of our lists: the rows out of the answer's own key (`shifts`, `credentials`, `timesheets`) and the total
// from `X-Total-Count`. No React in this file.

import { api, type Query } from "./api";

export type ListPage<Row> = {
  rows: Row[];
  total: number;
  /** F20: the filter's numbers, when the request asked for them (`includeCounts=1`). */
  counts?: Record<string, number>;
  /** F20: `X-Total-Hours` on timesheets: the hours of every matching line, not only this page. */
  hours?: number;
};

/** The numbers of an `includeCounts=1` answer. Anything not a number is left out. */
export function parseCounts(data: unknown): Record<string, number> | undefined {
  if (typeof data !== "object" || data === null || !("counts" in data)) return undefined;
  const { counts } = data as { counts: unknown };
  if (typeof counts !== "object" || counts === null) return undefined;
  return Object.fromEntries(Object.entries(counts).filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1])));
}

export async function fetchList<Row>(path: string, key: string, query: Query, signal: AbortSignal): Promise<ListPage<Row>> {
  const { data, total, headers } = await api.get<Record<string, Row[] | undefined>>(path, query, { signal });
  const rows = data[key] ?? [];
  const hours = Number(headers?.get("X-Total-Hours"));
  return {
    rows,
    total: total ?? rows.length,
    counts: parseCounts(data),
    hours: headers?.has("X-Total-Hours") && Number.isFinite(hours) ? hours : undefined,
  };
}

/** The phone's sort select: both directions of each field the list can sort by. */
export function sortOptions(fields: { field: string; asc: string; desc: string }[]): { value: string; label: string }[] {
  return fields.flatMap(({ field, asc, desc }) => [
    { value: field, label: asc },
    { value: `-${field}`, label: desc },
  ]);
}
