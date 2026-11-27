"use client";

// The two hooks every list uses: its state in the address, and its rows from the server, refreshed every 15 seconds.

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { ApiError } from "@/lib/client/api";
import { initialListData, listReducer, REFRESH_MS, shouldRefresh, type ListData } from "@/lib/client/list-data";
import { listHref, parseListState, type ListConfig, type ListState } from "@/lib/client/list-state";

export type ListUrl = {
  state: ListState;
  /** The address after a change, for filter and paging links ("open in a new tab" works). */
  href: (patch: Partial<ListState>) => string;
  /** Goes there. `replace` for typing in the search, so Back is not one step per letter. */
  go: (patch: Partial<ListState>, options?: { replace?: boolean }) => void;
};

/** A list's search, filter, sort, page and rows, read from and written to the address. Needs a `<Suspense>` above it. */
export function useListUrl(config: ListConfig): ListUrl {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const state = useMemo(() => parseListState(params, config), [params, config]);
  const href = useCallback((patch: Partial<ListState>) => listHref(pathname, params, config, patch, state), [pathname, params, config, state]);
  const go = useCallback(
    (patch: Partial<ListState>, options?: { replace?: boolean }) => {
      const target = href(patch);
      if (options?.replace) router.replace(target, { scroll: false });
      else router.push(target, { scroll: false });
    },
    [href, router],
  );
  return { state, href, go };
}

export type ListLoader<Row> = (signal: AbortSignal) => Promise<{ rows: Row[]; total: number }>;

type Options<Row> = {
  /** Fetches the page the current state asks for. Called again whenever `queryKey` changes and every 15 seconds. */
  load: ListLoader<Row>;
  /** Any string that changes when the request would: the state's query, the scope. */
  queryKey: string;
  /** True while rows are selected: the list must not move under a ticked box. */
  paused?: boolean;
  refreshMs?: number;
};

export type ListResult<Row> = ListData<Row> & { reload: () => void };

/**
 * The rows of one list. The first load shows skeleton rows. After that the old rows stay (dimmed) while new ones arrive.
 * It asks again every 15 seconds while the tab is visible and when the tab gets focus, never while a request of its own
 * is running, never while `paused`. A 401 is not shown here: the API client already sent the person to sign-in.
 */
export function useListData<Row>({ load, queryKey, paused = false, refreshMs = REFRESH_MS }: Options<Row>): ListResult<Row> {
  const [data, dispatch] = useReducer(listReducer<Row>, undefined, initialListData<Row>);
  const loadRef = useRef(load);
  const pausedRef = useRef(paused);
  const controller = useRef<AbortController | null>(null);
  const sequence = useRef(0);

  useEffect(() => {
    loadRef.current = load;
    pausedRef.current = paused;
  });

  const run = useCallback(async () => {
    controller.current?.abort();
    const mine = ++sequence.current;
    const abort = new AbortController();
    controller.current = abort;
    dispatch({ type: "request" });
    try {
      const { rows, total } = await loadRef.current(abort.signal);
      if (mine === sequence.current) dispatch({ type: "success", rows, total, at: Date.now() });
    } catch (error) {
      if (mine !== sequence.current || (error instanceof DOMException && error.name === "AbortError")) return;
      if (error instanceof Error && "status" in error && error.status === 401) return;
      dispatch({ type: "failure", message: error instanceof Error ? error.message : "Unknown error", status: error instanceof ApiError ? error.status : undefined });
    } finally {
      if (controller.current === abort && mine === sequence.current) controller.current = null;
    }
  }, []);

  // A new query (filter, search, sort, page) starts a request at once and drops any earlier one.
  useEffect(() => {
    void run();
    return () => {
      controller.current?.abort();
      sequence.current += 1;
      controller.current = null;
    };
  }, [run, queryKey]);

  // The 15-second refresh, and a refresh when the tab comes back.
  useEffect(() => {
    const refresh = () => {
      if (shouldRefresh({ visible: document.visibilityState === "visible", paused: pausedRef.current, inFlight: controller.current !== null })) void run();
    };
    const timer = window.setInterval(refresh, refreshMs);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [run, refreshMs]);

  return { ...data, reload: () => void run() };
}
