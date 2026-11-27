"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** How long a row that just changed keeps its marker tint (DESIGN.md "Motion"). */
export const CHANGED_MS = 1200;

/**
 * The ids of rows that just changed (posted, cancelled, claimed). `mark(id)` tints the row for a moment, then lets go.
 * The fade is CSS (`is-new`). With reduced motion the tint holds for the same time and switches off.
 */
export function useChanged(): { changed: ReadonlySet<string>; mark: (id: string) => void } {
  const [changed, setChanged] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Set<number>());

  useEffect(() => {
    const live = timers.current;
    return () => live.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const mark = useCallback((id: string) => {
    setChanged((current) => new Set(current).add(id));
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      setChanged((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }, CHANGED_MS + 100);
    timers.current.add(timer);
  }, []);

  return { changed, mark };
}
