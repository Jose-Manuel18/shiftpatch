"use client";

// What the nurse's four sections share. A claim moves a shift from Open shifts to My shifts and a cancel moves it back, so
// every list asks again after an action, and the row that changed holds the marker for a moment (DESIGN.md "Motion").

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/** How long a changed row holds the marker. */
export const MARK_MS = 1200;
/** If the row never turns up (the list is on another page), the mark is dropped after this long. */
const GIVE_UP_MS = 6000;

type Sync = {
  /** Goes up after every action. Each list puts it in its query key, so every list asks again at once. */
  tick: number;
  refreshAll: () => void;
  /** The shift or credential that just changed, until its mark runs out. */
  changedId: string | undefined;
  markChanged: (id: string) => void;
  /** A list calls this when it has drawn the marked row: the mark ends 1.2 s later. */
  shown: (id: string) => void;
};

const SyncContext = createContext<Sync | null>(null);

export function NurseSyncProvider({ children }: { children: ReactNode }) {
  const [tick, setTick] = useState(0);
  const [changedId, setChangedId] = useState<string | undefined>();
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const refreshAll = useCallback(() => setTick((value) => value + 1), []);
  const markChanged = useCallback((id: string) => {
    window.clearTimeout(timer.current);
    setChangedId(id);
    timer.current = window.setTimeout(() => setChangedId(undefined), GIVE_UP_MS);
  }, []);
  const shown = useCallback((id: string) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setChangedId((current) => (current === id ? undefined : current)), MARK_MS);
  }, []);

  const value = useMemo(() => ({ tick, refreshAll, changedId, markChanged, shown }), [tick, refreshAll, changedId, markChanged, shown]);
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useNurseSync(): Sync {
  const context = useContext(SyncContext);
  if (!context) throw new Error("useNurseSync needs a NurseSyncProvider");
  return context;
}

/** The marked row's id while it is still marked, for the list that draws it. Calls `shown` once the row is on screen. */
export function useMarkedRow(ids: string[]): string | undefined {
  const { changedId, shown } = useNurseSync();
  const visible = changedId !== undefined && ids.includes(changedId) ? changedId : undefined;
  useEffect(() => {
    if (visible) shown(visible);
  }, [visible, shown]);
  return visible;
}
