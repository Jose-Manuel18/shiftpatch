"use client";

// The banner (DESIGN.md "The banner"): the result of the last action, in the server's own words. One element carries
// `notification-banner` for success and error alike, and the only text inside it is the message. It stays until the
// next action starts, and a reload or page navigation clears it (except a 401 redirect marked `keepAcrossNav`).
// Filtering, sorting, paging and the 15-second refresh never touch it.

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/client/api";
import { AlertIcon, CheckIcon } from "./icons";

export type BannerState = { kind: "ok" | "bad"; message: string; keepAcrossNav?: boolean } | null;

type BannerApi = {
  banner: BannerState;
  success: (message: string) => void;
  error: (message: string, options?: { keepAcrossNav?: boolean }) => void;
  clear: () => void;
};

const BannerContext = createContext<BannerApi | null>(null);

export function BannerProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [banner, setBanner] = useState<BannerState>(null);
  const [seenPath, setSeenPath] = useState(pathname);
  if (pathname !== seenPath) {
    setSeenPath(pathname);
    if (banner) setBanner(banner.keepAcrossNav ? { kind: banner.kind, message: banner.message } : null);
  }
  const success = useCallback((message: string) => setBanner({ kind: "ok", message }), []);
  const error = useCallback((message: string, options?: { keepAcrossNav?: boolean }) => setBanner({ kind: "bad", message, keepAcrossNav: options?.keepAcrossNav }), []);
  const clear = useCallback(() => setBanner(null), []);
  const value = useMemo(() => ({ banner, success, error, clear }), [banner, success, error, clear]);
  return <BannerContext.Provider value={value}>{children}</BannerContext.Provider>;
}

export function useBanner(): BannerApi {
  const context = useContext(BannerContext);
  if (!context) throw new Error("useBanner needs a BannerProvider");
  return context;
}

/**
 * The strip and its always-present live region. Put one on a page: the pinned one under the top bar, or, on the sign-in
 * page, the one in the form's column. Two on one page would give the checks two elements with the same test ID.
 */
export function Banner({ pinned = false }: { pinned?: boolean }) {
  const { banner } = useBanner();
  const wrapper = useRef<HTMLDivElement>(null);

  // The pinned banner's real height (a long message wraps), so each section's bar pins right under it.
  useEffect(() => {
    const node = wrapper.current;
    if (!pinned || !node) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--pinned-top", `${node.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--pinned-top");
    };
  }, [pinned]);

  const strip = banner && (
    <div
      key={`${banner.kind}:${banner.message}`}
      className={`banner ${banner.kind === "ok" ? "banner-ok" : "banner-bad"}`}
      data-testid="notification-banner"
      role={banner.kind === "ok" ? "status" : "alert"}
    >
      <div className="banner-inner">
        {banner.kind === "ok" ? <CheckIcon /> : <AlertIcon />}
        <span>{banner.message}</span>
      </div>
    </div>
  );

  // A success line is put into a polite live region that is in the page from the first paint: a `role="status"` that only
  // appears with its text is skipped by some screen readers. A refusal is a `role="alert"`, which is announced the moment it
  // is added, so it sits outside that region and is never read twice. The region's own `aria-live` never changes.
  return (
    <div ref={wrapper} className={pinned ? "pin" : undefined}>
      <div aria-live="polite">{banner?.kind === "ok" && strip}</div>
      {banner?.kind === "bad" && strip}
    </div>
  );
}

/**
 * Runs one action the way DESIGN.md "States of every action" says: the old banner goes at once, the button turns busy,
 * a second click while busy is ignored, then the banner shows the success line or the server's exact error.
 * Returns the result, or undefined when the action failed.
 */
export function useAction() {
  const { success, error, clear } = useBanner();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const run = useCallback(
    async <T,>(action: () => Promise<T>, successMessage?: string | ((result: T) => string)): Promise<T | undefined> => {
      if (running.current) return undefined;
      running.current = true;
      clear();
      setBusy(true);
      try {
        const result = await action();
        if (successMessage !== undefined) success(typeof successMessage === "function" ? successMessage(result) : successMessage);
        return result;
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === "AbortError") return undefined;
        error(caught instanceof ApiError ? caught.message : "Something went wrong. Check the list before trying again.");
        return undefined;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [clear, success, error],
  );

  const active = useCallback(() => running.current, []);

  return { run, busy, active };
}
