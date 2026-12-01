"use client";

// The two hooks every list uses: its state in the address, and its rows from the server, refreshed every 15 seconds.

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ApiError } from "@/lib/client/api";
import { initialListData, isStale, listReducer, REFRESH_MS, shouldRefresh, type ListData } from "@/lib/client/list-data";
import type { ListPage } from "@/lib/client/fetch-list";
import { listHref, parseListState, type ListConfig, type ListState } from "@/lib/client/list-state";
import { useOnScreen } from "./on-screen";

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

export type ListLoader<Row> = (signal: AbortSignal) => Promise<ListPage<Row>>;

type Options<Row> = {
  /** Fetches the page the current state asks for. Called again whenever `queryKey` or `refreshKey` changes and every 15 seconds. */
  load: ListLoader<Row>;
  /** Any string that changes when the request query changes (filter, search, sort, page, dates, scope). */
  queryKey: string;
  /** Bumped after an action (`tick` from `usePageSync`): refreshes silently in place so the page never dims on every click. */
  refreshKey?: string | number;
  /** True while rows are selected: the list must not move under a ticked box. */
  paused?: boolean;
  refreshMs?: number;
};

export type ListResult<Row> = ListData<Row> & { reload: () => void; /** False while a new `queryKey` has not finished loading yet. */ settled: boolean };

/**
 * The rows of one list. The first load shows skeleton rows. User-driven filter/page changes keep old rows (dimmed if slow)
 * while new ones arrive. Background 15-second polls, focus refreshes and post-action syncs (`refreshKey`) run silently in place
 * with no flicker. A 401 is not shown here: the API client already sent the person to sign-in.
 */
export function useListData<Row>({ load, queryKey, refreshKey, paused = false, refreshMs = REFRESH_MS }: Options<Row>): ListResult<Row> {
  const [data, dispatch] = useReducer(listReducer<Row>, undefined, initialListData<Row>);
  const [settledKey, setSettledKey] = useState<string | undefined>();
  const loadRef = useRef(load);
  const pausedRef = useRef(paused);
  const queryKeyRef = useRef(queryKey);
  const prevQueryKey = useRef<string | undefined>(undefined);
  const lastStartedAt = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const onScreen = useOnScreen();

  useEffect(() => {
    loadRef.current = load;
    pausedRef.current = paused;
    queryKeyRef.current = queryKey;
  });

  const run = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    controller.current?.abort();
    const mine = ++sequence.current;
    const forKey = queryKeyRef.current;
    const abort = new AbortController();
    controller.current = abort;
    lastStartedAt.current = Date.now();
    dispatch({ type: "request", silent });
    try {
      const { rows, total, counts, hours } = await loadRef.current(abort.signal);
      if (mine === sequence.current) {
        setSettledKey(forKey);
        dispatch({ type: "success", rows, total, counts, hours, at: Date.now() });
      }
    } catch (error) {
      if (mine !== sequence.current || (error instanceof DOMException && error.name === "AbortError")) return;
      if (error instanceof Error && "status" in error && error.status === 401) return;
      dispatch({ type: "failure", message: error instanceof Error ? error.message : "Unknown error", status: error instanceof ApiError ? error.status : undefined });
    } finally {
      if (controller.current === abort && mine === sequence.current) controller.current = null;
    }
  }, []);

  // A new query (filter, search, sort, page) runs visibly; a post-action `refreshKey` bump runs silently in place.
  useEffect(() => {
    const queryChanged = prevQueryKey.current !== queryKey;
    prevQueryKey.current = queryKey;
    queryKeyRef.current = queryKey;
    void run({ silent: !queryChanged });
    return () => {
      controller.current?.abort();
      sequence.current += 1;
      controller.current = null;
    };
  }, [run, queryKey, refreshKey]);

  // The silent 15-second refresh, and a silent refresh when the tab comes back (deduped so visibilitychange + focus don't double-fire).
  // F20: only while the list's section is on screen. Scrolled back into view with rows older than one refresh, it asks at once.
  useEffect(() => {
    const may = () =>
      shouldRefresh({ visible: document.visibilityState === "visible", onScreen: onScreen?.isOn() ?? true, paused: pausedRef.current, inFlight: controller.current !== null });
    const refresh = (dedupe = false) => {
      if (dedupe && Date.now() - lastStartedAt.current < 1000) return;
      if (may()) void run({ silent: true });
    };
    const timer = window.setInterval(() => refresh(false), refreshMs);
    const onReturn = () => refresh(true);
    const unsubscribe = onScreen?.subscribe((on) => {
      if (on && isStale(lastStartedAt.current, Date.now(), refreshMs) && may()) void run({ silent: true });
    });
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      window.clearInterval(timer);
      unsubscribe?.();
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [run, refreshMs, onScreen]);

  return { ...data, settled: settledKey === queryKey, reload: () => void run() };
}
