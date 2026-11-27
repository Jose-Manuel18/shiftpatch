"use client";

// Starts PostHog, and only when it is allowed (README, "Analytics"). The decision is `planAnalytics` in `src/lib/client/analytics.ts`:
// a browser privacy signal (GPC, DNT) wins, then the signed-in person's own "Don't measure my use" switch, which the server holds
// (`GET /api/me/analytics`). Nothing is loaded without `NEXT_PUBLIC_POSTHOG_KEY`. The page offers the switch to `/privacy` too.

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { api } from "@/lib/client/api";
import {
  applyIdentity,
  browserPrivacySignal,
  holdAnalytics,
  parsePreference,
  pauseAnalytics,
  planAnalytics,
  resumeAnalytics,
  setViewerRole,
  startAnalytics,
  track,
  type Plan,
  type PostHogLike,
  type Preference,
  type PreferenceState,
} from "@/lib/client/analytics";
import { useSession } from "./session";

type PreferenceApi = {
  /** What the server said about the signed-in person, `"pending"` while it is being asked, `"failed"` when it could not say. */
  preference: PreferenceState;
  /** A browser privacy signal is on: nothing is sent from this browser whatever the switch says. Undefined until the browser was asked. */
  signal: boolean | undefined;
  /** This deployment measures nobody until they allow it (`ANALYTICS_REQUIRE_CONSENT`). */
  requireConsent: boolean;
  /** Saves the switch (`PUT /api/me/analytics`). Throws the server's `ApiError`. */
  save: (optOut: boolean) => Promise<void>;
};

const PreferenceContext = createContext<PreferenceApi | null>(null);

export function useAnalyticsPreference(): PreferenceApi {
  const context = useContext(PreferenceContext);
  if (!context) throw new Error("useAnalyticsPreference needs an AnalyticsProvider");
  return context;
}

/**
 * `posthogKey` comes from the server (`NEXT_PUBLIC_POSTHOG_KEY`, read when the page is served). With no key, the `import()` below is never
 * reached, so the library is not downloaded.
 */
export function AnalyticsProvider({ posthogKey, requireConsent, children }: { posthogKey: string | undefined; requireConsent: boolean; children: ReactNode }) {
  const { status, user } = useSession();
  const userId = user?.id;
  const [loaded, setLoaded] = useState<{ userId: string; state: Preference | "failed" } | undefined>();
  // The browser's own word, asked in the browser. On the server, and while the page hydrates, it is not known yet (nothing runs then).
  const signal = useSyncExternalStore(
    () => () => undefined,
    () => browserPrivacySignal(navigator, window),
    () => undefined,
  );

  // What the server holds for whoever is signed in. Another person, or the same one again after a sign-out, is asked again.
  useEffect(() => {
    if (status !== "signed-in" || !userId) return;
    const controller = new AbortController();
    api
      .get("/api/me/analytics", undefined, { signal: controller.signal })
      .then(({ data }) => setLoaded({ userId, state: parsePreference(data) ?? "failed" }))
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) setLoaded({ userId, state: "failed" });
      });
    return () => controller.abort();
  }, [status, userId]);

  const preference: PreferenceState = loaded && loaded.userId === userId ? loaded.state : "pending";

  const save = useCallback(
    async (optOut: boolean) => {
      if (!userId) return;
      const { data } = await api.put("/api/me/analytics", { optOut });
      setLoaded({ userId, state: parsePreference(data) ?? "failed" });
    },
    [userId],
  );

  const value = useMemo<PreferenceApi>(() => ({ preference, signal, requireConsent, save }), [preference, signal, requireConsent, save]);

  return (
    <PreferenceContext.Provider value={value}>
      <Runner posthogKey={posthogKey} />
      {children}
    </PreferenceContext.Provider>
  );
}

/** Applies the plan: starts PostHog when allowed, names the visitor by its pseudonym, stops and clears everything when not. */
function Runner({ posthogKey }: { posthogKey: string | undefined }) {
  const pathname = usePathname();
  const { status, user } = useSession();
  const { preference, signal, requireConsent } = useAnalyticsPreference();
  const role = user?.role;
  const started = useRef<Promise<boolean> | undefined>(undefined);
  const lastPath = useRef<string | undefined>(undefined);
  // The plan that has been carried out (PostHog started, identity applied). A page view waits for it, so it is never sent too early.
  const [applied, setApplied] = useState<Plan | undefined>();

  // Until the browser has been asked about its privacy signal, nothing runs.
  const plan = useMemo(
    () => (signal === undefined ? ({ kind: "wait" } as const) : planAnalytics({ signal, requireConsent, status, role, preference })),
    [signal, requireConsent, status, role, preference],
  );

  useEffect(() => {
    if (!posthogKey) return;
    let cancelled = false;
    if (plan.kind === "wait") {
      holdAnalytics(true);
      return;
    }
    if (plan.kind === "off") {
      holdAnalytics(false);
      pauseAnalytics();
      return;
    }
    void (async () => {
      started.current ??= startAnalytics(posthogKey, () => import("posthog-js").then((module) => module.default as unknown as PostHogLike));
      if (!(await started.current) || cancelled) return;
      resumeAnalytics();
      setViewerRole(role);
      applyIdentity(plan.identity);
      holdAnalytics(false);
      setApplied(plan);
    })();
    return () => {
      cancelled = true;
    };
  }, [plan, role, posthogKey]);

  // One page view per page, once the plan is "on" so it already knows the role. No query string ever reaches here: only the path.
  useEffect(() => {
    if (!posthogKey || applied !== plan || plan.kind !== "on" || lastPath.current === pathname) return;
    lastPath.current = pathname;
    track.pageView();
  }, [pathname, applied, plan, posthogKey]);

  return null;
}
