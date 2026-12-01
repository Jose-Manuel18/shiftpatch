"use client";

import { useRef, type ReactNode } from "react";
import { useKeepFocus } from "./keep-focus";
import { OnScreenProvider, useOnScreenSource } from "./on-screen";

/** One section of a role page: a heading, one sentence that says what the heading does not, then its bar and list. */
export function Section({ id, title, hint, children }: { id: string; title: string; hint?: ReactNode; children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  useKeepFocus(section);
  // F20: the lists inside refresh in the background only while the section is on screen.
  const onScreen = useOnScreenSource(section);
  return (
    <section ref={section} className="section" id={id} aria-labelledby={`${id}-h`}>
      <div className="section-head">
        <h2 id={`${id}-h`}>{title}</h2>
        {hint && <p>{hint}</p>}
      </div>
      <OnScreenProvider value={onScreen}>{children}</OnScreenProvider>
    </section>
  );
}
