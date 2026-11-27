"use client";

// Starts PostHog once, and tells it two things from the app: which page is open (by hand, path only) and the role of whoever is
// signed in. Nothing happens without `NEXT_PUBLIC_POSTHOG_KEY`. All the rules are in `src/lib/client/analytics.ts`.

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { resetAnalytics, setViewerRole, startAnalytics, track, type PostHogLike } from "@/lib/client/analytics";
import { useSession } from "./session";

// Read at build time. With no key, the `import()` below is never reached, so the library is not downloaded.
const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;

export function Analytics() {
  const pathname = usePathname();
  const { status, user } = useSession();
  const role = user?.role;
  const started = useRef<Promise<boolean> | undefined>(undefined);
  const lastRole = useRef<typeof role>(undefined);
  const lastPath = useRef<string | undefined>(undefined);

  // Once, and only with a key. `started` is kept so the first page view waits for PostHog to be ready.
  useEffect(() => {
    if (!KEY || started.current) return;
    started.current = startAnalytics(KEY, () => import("posthog-js").then((module) => module.default as unknown as PostHogLike));
  }, []);

  // Who is signed in. Signing out, or signing in as someone else, makes a fresh anonymous visitor: `reset()`, never `identify()`.
  useEffect(() => {
    if (status === "loading") return;
    if (lastRole.current && lastRole.current !== role) resetAnalytics();
    lastRole.current = role;
    setViewerRole(role);
  }, [status, role]);

  // One page view per page, after the session check so it already knows the role. No query string ever reaches here: only the path.
  useEffect(() => {
    if (!KEY || status === "loading" || lastPath.current === pathname) return;
    lastPath.current = pathname;
    void started.current?.then((ok) => {
      if (ok) track.pageView();
    });
  }, [pathname, status]);

  return null;
}
