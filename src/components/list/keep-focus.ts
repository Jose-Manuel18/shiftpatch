"use client";

import { useEffect, type RefObject } from "react";

/**
 * Keeps a keyboard's place in a section when the thing that had focus goes away: a claimed shift leaves the list, a cancelled
 * one loses its cancel button, a reviewed credential loses "Approve". Without this the browser drops focus to the top of the
 * page. Focus goes to the row itself when it is still there, to the row that took its place when it is not, and to the
 * section's heading when the list is empty. It lands on the row, never on a button: a key still held down must not claim or
 * cancel the next shift. Nothing moves while something else holds focus, and nothing scrolls.
 */
export function useKeepFocus(section: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = section.current;
    if (!root) return;
    let last: { element: Element; row: Element | null; rows: Element | null; index: number } | undefined;

    const remember = (event: FocusEvent) => {
      const element = event.target;
      if (!(element instanceof Element)) return;
      const row = element.closest("li, tbody tr");
      const rows = row?.parentElement ?? null;
      last = { element, row, rows, index: row && rows ? Array.prototype.indexOf.call(rows.children, row) : -1 };
    };
    // Focus that moves on by itself (Tab, a click elsewhere or on blank page space) is not lost focus.
    const forget = (event: FocusEvent) => {
      if (event.relatedTarget) last = undefined;
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!last) return;
      const target = event.target instanceof Node ? event.target : null;
      if (!target || !root.contains(target) || (last.row && !last.row.contains(target))) last = undefined;
    };

    const restore = () => {
      if (!last || last.element.isConnected) return;
      const lost = last;
      last = undefined;
      const active = document.activeElement;
      if (active && active !== document.body) return;
      let target: Element | null | undefined;
      if (lost.row?.isConnected) target = lost.row;
      else if (lost.rows?.isConnected && lost.index >= 0) target = lost.rows.children[Math.min(lost.index, lost.rows.children.length - 1)];
      target ??= root.querySelector("h2");
      if (!(target instanceof HTMLElement)) return;
      if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    };

    const observer = new MutationObserver(restore);
    observer.observe(root, { childList: true, subtree: true });
    root.addEventListener("focusin", remember);
    root.addEventListener("focusout", forget);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      observer.disconnect();
      root.removeEventListener("focusin", remember);
      root.removeEventListener("focusout", forget);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [section]);
}
