"use client";

// F20: whether a section is on screen, so its lists stop asking every 15 seconds while it is scrolled away (DESIGN.md "Fresh
// data"). A role page holds six lists; a person reads one or two at a time. Every list still loads at once on the first paint,
// so every test ID and row is there; only the background refresh waits, and a list that comes back into view after more than
// one refresh asks again at once.

import { createContext, useContext, useEffect, useState, type RefObject } from "react";

export type OnScreen = {
  /** True until the browser has said otherwise, so nothing waits on the first paint. */
  isOn: () => boolean;
  /** Called with the new value each time the section comes into or goes out of view. */
  subscribe: (listener: (on: boolean) => void) => () => void;
};

function createOnScreen(): OnScreen & { set: (on: boolean) => void } {
  let on = true;
  const listeners = new Set<(on: boolean) => void>();
  return {
    isOn: () => on,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set: (next) => {
      if (next === on) return;
      on = next;
      for (const listener of listeners) listener(on);
    },
  };
}

const OnScreenContext = createContext<OnScreen | null>(null);

export const OnScreenProvider = OnScreenContext.Provider;

/** The section's on-screen state, read by the lists inside it. `null` outside a section: such a list always counts as on screen. */
export const useOnScreen = () => useContext(OnScreenContext);

/**
 * Watches `ref` with an `IntersectionObserver`. A section within 200 px of the window counts as on screen, so a list is fresh by
 * the time it scrolls in. Where the browser has no observer, every section stays on screen, as before.
 */
export function useOnScreenSource(ref: RefObject<HTMLElement | null>): OnScreen {
  const [source] = useState(createOnScreen);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) source.set(entry.isIntersecting);
    }, { rootMargin: "200px 0px" });
    observer.observe(node);
    return () => {
      observer.disconnect();
      source.set(true);
    };
  }, [ref, source]);
  return source;
}
