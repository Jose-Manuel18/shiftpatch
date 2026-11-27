"use client";

// What the sections of one page share. After any action every list and count asks again (`tick`), so a number never
// disagrees with the list beside it. The row that changed holds the marker for a moment (`mark`, `useMarked`), even when it
// moves to another list (a claim moves a shift from Open shifts to My shifts). And the page head says when the lists were
// last fresh (`updated`). One provider per page: the three role pages and the record pages each wrap their sections in it.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/** How long a changed row holds the marker once it is on screen (DESIGN.md "Motion"). */
export const MARK_MS = 1200;
/** If the row never turns up (its list is on another page), the mark is dropped after this long. */
const GIVE_UP_MS = 6000;

type Sync = {
  /** Goes up after every action. Each list puts it in its query key, so every list asks again at once. */
  tick: number;
  refreshAll: () => void;
  /** A list got an answer at this time. The page head shows the latest. */
  updated: number | undefined;
  loaded: (at: number) => void;
  /** The shifts, credentials and so on that just changed, until their marks run out. */
  changed: ReadonlySet<string>;
  /** Mark one row, or several (a bulk cancel). */
  mark: (...ids: string[]) => void;
  /** A list calls this when it has drawn a marked row: the mark ends `MARK_MS` later. */
  shown: (id: string) => void;
};

const SyncContext = createContext<Sync | null>(null);

export function PageSyncProvider({ children }: { children: ReactNode }) {
  const [tick, setTick] = useState(0);
  const [updated, setUpdated] = useState<number | undefined>();
  const [changed, setChanged] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<string, number>());
  const fading = useRef(new Set<string>());

  useEffect(() => {
    const live = timers.current;
    return () => live.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const drop = useCallback((id: string) => {
    timers.current.delete(id);
    fading.current.delete(id);
    setChanged((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }, []);

  const refreshAll = useCallback(() => setTick((value) => value + 1), []);
  const loaded = useCallback((at: number) => setUpdated((current) => (current === undefined || at > current ? at : current)), []);

  const mark = useCallback(
    (...ids: string[]) => {
      for (const id of ids) {
        window.clearTimeout(timers.current.get(id));
        fading.current.delete(id);
        timers.current.set(id, window.setTimeout(() => drop(id), GIVE_UP_MS));
      }
      setChanged((current) => new Set([...current, ...ids]));
    },
    [drop],
  );

  const shown = useCallback(
    (id: string) => {
      if (fading.current.has(id) || !timers.current.has(id)) return;
      fading.current.add(id);
      window.clearTimeout(timers.current.get(id));
      timers.current.set(id, window.setTimeout(() => drop(id), MARK_MS));
    },
    [drop],
  );

  const value = useMemo(() => ({ tick, refreshAll, updated, loaded, changed, mark, shown }), [tick, refreshAll, updated, loaded, changed, mark, shown]);
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function usePageSync(): Sync {
  const context = useContext(SyncContext);
  if (!context) throw new Error("usePageSync needs a PageSyncProvider");
  return context;
}

const NONE: ReadonlySet<string> = new Set();

/** Which of these rows are marked right now, for the list that draws them. Tells the provider once they are on screen. */
export function useMarked(ids: readonly string[]): ReadonlySet<string> {
  const { changed, shown } = usePageSync();
  const visible = changed.size === 0 ? [] : ids.filter((id) => changed.has(id));
  const key = visible.join("\n");
  useEffect(() => {
    if (key !== "") key.split("\n").forEach(shown);
  }, [key, shown]);
  return visible.length === 0 ? NONE : new Set(visible);
}

/** Tells the page head when this list last got an answer. */
export function useReportUpdated(updatedAt: number | undefined) {
  const { loaded } = usePageSync();
  useEffect(() => {
    if (updatedAt !== undefined) loaded(updatedAt);
  }, [updatedAt, loaded]);
}
