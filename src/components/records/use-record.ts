"use client";

// One record, loaded alone from its own address (DESIGN.md "Record pages": a page opened in a new tab has nothing else to go
// on). It asks again after every action on the page (`tick`) and every 15 seconds, like the lists, and tells "not found" (the id
// is wrong, or hidden from this viewer) from "the server could not answer".

import { isNotFound } from "@/lib/client/records";
import { useListData } from "@/components/list/use-list";
import { usePageSync } from "@/components/list/sync";

export type RecordState<T> = {
  phase: "loading" | "ready" | "missing" | "failed";
  record: T | undefined;
  /** The server's own words, for `missing` and `failed`. */
  error: string | undefined;
  reload: () => void;
};

export function useRecord<T>(load: (signal: AbortSignal) => Promise<T>, key: string): RecordState<T> {
  const { tick } = usePageSync();
  const list = useListData<T>({
    queryKey: JSON.stringify([key, tick]),
    load: async (signal) => ({ rows: [await load(signal)], total: 1 }),
  });
  const record = list.rows[0];
  if (record !== undefined) return { phase: "ready", record, error: undefined, reload: list.reload };
  if (list.phase === "failed") return { phase: isNotFound(list.errorStatus) ? "missing" : "failed", record: undefined, error: list.error, reload: list.reload };
  return { phase: "loading", record: undefined, error: undefined, reload: list.reload };
}
