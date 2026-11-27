"use client";

import { useEffect, useState } from "react";

/**
 * The device's clock as a Date, refreshed every 30 seconds and when the tab comes back, so "Today" and "has started"
 * roll over by themselves (DESIGN.md "Refresh"). Render never calls `new Date()`: this does, once per tick.
 */
export function useNow(everyMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, everyMs);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [everyMs]);
  return now;
}
