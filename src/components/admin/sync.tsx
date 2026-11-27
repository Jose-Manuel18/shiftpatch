"use client";

// What the admin page's five sections share. After any action (a cancel, a review) every list and count asks again, so a
// number never disagrees with the list beside it. And the page head says when the lists were last fresh.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

type Sync = {
  /** Goes up on every action. Part of each list's `queryKey`, so each one loads again at once. */
  tick: number;
  refreshAll: () => void;
  /** A list got an answer at this time. The page head shows the latest. */
  loaded: (at: number) => void;
  updated: number | undefined;
};

const SyncContext = createContext<Sync | null>(null);

export function AdminSyncProvider({ children }: { children: ReactNode }) {
  const [tick, setTick] = useState(0);
  const [updated, setUpdated] = useState<number | undefined>();
  const refreshAll = useCallback(() => setTick((current) => current + 1), []);
  const loaded = useCallback((at: number) => setUpdated((current) => (current === undefined || at > current ? at : current)), []);
  const value = useMemo(() => ({ tick, refreshAll, loaded, updated }), [tick, refreshAll, loaded, updated]);
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useAdminSync(): Sync {
  const context = useContext(SyncContext);
  if (!context) throw new Error("useAdminSync needs an AdminSyncProvider");
  return context;
}
