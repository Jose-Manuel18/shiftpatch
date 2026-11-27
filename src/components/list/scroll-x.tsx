"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A wide table's own box: it scrolls sideways so the page never does. While it really overflows it is a Tab stop with a
 * name ("Timesheets table, scrolls sideways"), so a keyboard can scroll it with the arrow keys even when no cell holds a
 * link. When everything fits it is a plain box and no extra stop.
 */
export function ScrollX({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [name, setName] = useState<string | undefined>();

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const measure = () => {
      const overflows = node.scrollWidth > node.clientWidth + 1;
      const heading = node.closest("section")?.querySelector("h2")?.textContent ?? "";
      setName(overflows ? `${heading} table, scrolls sideways`.trim() : undefined);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    for (const child of node.children) observer.observe(child);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={box} className="scroll-x" {...(name ? { tabIndex: 0, role: "group", "aria-label": name } : {})}>
      {children}
    </div>
  );
}
