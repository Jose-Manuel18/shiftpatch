"use client";

// A list's date window in the address (`{prefix}.dates`, or `.from` and `.to`), and the `from` and `to` it sends.
// Needs a `<Suspense>` above it, like `useListUrl`.

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import { parseWindow, resolveWindow, windowHref, type Preset, type Resolved, type WindowState } from "@/lib/client/date-window";
import { useNow } from "./use-now";

export type DateWindow = {
  state: WindowState;
  /** The dates the API takes right now. A preset is worked out again every 30 seconds, so Today rolls over at midnight. */
  resolved: Resolved;
  /** A string that changes when the dates sent change: part of a list's `queryKey`. */
  key: string;
  go: (next: WindowState, options?: { replace?: boolean }) => void;
};

export function useDateWindow(prefix: string, presets: readonly Preset[]): DateWindow {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const now = useNow();
  const state = useMemo(() => parseWindow(params, prefix, presets), [params, prefix, presets]);
  const resolved = useMemo(() => resolveWindow(state, now), [state, now]);
  const go = useCallback(
    (next: WindowState, options?: { replace?: boolean }) => {
      const target = windowHref(pathname, params, prefix, next);
      if (options?.replace) router.replace(target, { scroll: false });
      else router.push(target, { scroll: false });
    },
    [pathname, params, prefix, router],
  );
  return { state, resolved, key: `${resolved.from ?? ""}|${resolved.to ?? ""}`, go };
}
