"use client";

import { useEffect } from "react";
import type { ListData } from "@/lib/client/list-data";
import { clampPage, type ListState } from "@/lib/client/list-state";

/**
 * A list that shrinks under the person (a shift was claimed while they were on page 4) must not leave them on an empty
 * page: once the total is known, a page past the end goes to the last page that has rows. Never while loading or failed.
 */
export function useClampPage(data: Pick<ListData<unknown>, "phase" | "total" | "hasLoaded" | "refreshing">, state: Pick<ListState, "page" | "rows">, go: (patch: { page: number }, options?: { replace?: boolean }) => void) {
  const { phase, total, hasLoaded, refreshing } = data;
  const { page, rows } = state;
  useEffect(() => {
    if (!hasLoaded || phase !== "ready" || refreshing || page <= 1) return;
    const last = clampPage(page, total, rows);
    if (last < page) go({ page: last }, { replace: true });
  }, [hasLoaded, phase, refreshing, total, page, rows, go]);
}
