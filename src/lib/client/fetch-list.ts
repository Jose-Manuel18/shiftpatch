// One page of one of our lists: the rows out of the answer's own key (`shifts`, `credentials`, `timesheets`) and the total
// from `X-Total-Count`. No React in this file.

import { api, type Query } from "./api";

export async function fetchList<Row>(path: string, key: string, query: Query, signal: AbortSignal): Promise<{ rows: Row[]; total: number }> {
  const { data, total } = await api.get<Record<string, Row[] | undefined>>(path, query, { signal });
  const rows = data[key] ?? [];
  return { rows, total: total ?? rows.length };
}

/** The phone's sort select: both directions of each field the list can sort by. */
export function sortOptions(fields: { field: string; asc: string; desc: string }[]): { value: string; label: string }[] {
  return fields.flatMap(({ field, asc, desc }) => [
    { value: field, label: asc },
    { value: `-${field}`, label: desc },
  ]);
}
