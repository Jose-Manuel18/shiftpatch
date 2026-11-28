"use client";

// The numbers of a status filter that has no counts route (credential status, cancel reason, audit outcome): one
// `limit=1` request per value, read from `X-Total-Count`. Counted by the server with the list's own search, so a number
// never disagrees with the list under it. They ask again every 15 seconds like the lists do.

import { api } from "@/lib/client/api";
import { countByValue } from "@/lib/client/admin";
import { useListData } from "@/components/list/use-list";

type Props = {
  path: string;
  /** The API parameter the filter sends: `status`, `reason`, `outcome`. */
  param: string;
  values: readonly string[];
  q: string;
  tick: number;
  /** Other parameters every request carries, such as the nurse a record page is about. */
  extra?: Record<string, string>;
};

export function useFilterCounts({ path, param, values, q, tick, extra }: Props): Record<string, number> | undefined {
  const counts = useListData<Record<string, number>>({
    queryKey: JSON.stringify([path, param, values, q, extra]),
    refreshKey: tick,
    load: async (signal) => {
      const record = await countByValue(values, async (value) => {
        const { total } = await api.get(path, { ...extra, [param]: value, q: q.trim(), limit: 1 }, { signal });
        return total ?? 0;
      });
      return { rows: [record], total: 1 };
    },
  });
  return counts.rows[0];
}
