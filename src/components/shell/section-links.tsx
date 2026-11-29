"use client";

// The links to a role page's sections, pinned under the banner (DESIGN.md "Navigation": a table of contents, not a menu).
// Every section is already on the page, so nothing hides behind a link: it only moves you, and says where you are.

import { useEffect, useRef, useState } from "react";
import { currentSection } from "@/lib/client/section-spy";
import { useJumpSections } from "./quick-jump";

/** `search` is the prefix of the list in the section that has a search field, so the quick jump can offer "searched for". */
export type SectionLink = { id: string; label: string; search?: string };

export function SectionLinks({ sections }: { sections: readonly SectionLink[] }) {
  useJumpSections(sections);
  const [nav, setNav] = useState<HTMLElement | null>(null);
  const [current, setCurrent] = useState<string | undefined>(sections[0]?.id);
  /**
   * The link the person just pressed. It matters where scrolling cannot tell sections apart: at the bottom of a short page, and
   * among sections that sit side by side. It ends when scrolling moves on to another section.
   */
  const chosen = useRef<string | undefined>(undefined);

  // The bar's real height, so each section's own bar pins right under it and a jump lands below it.
  useEffect(() => {
    if (!nav) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--sections-top", `${nav.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--sections-top");
    };
  }, [nav]);

  // Which section is being read: the lowest one whose top has reached the line under the pinned bars.
  useEffect(() => {
    if (!nav) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const root = document.documentElement;
      const line = nav.getBoundingClientRect().bottom + 24;
      const tops = sections.flatMap(({ id }) => {
        const node = document.getElementById(id);
        return node ? [{ id, top: node.getBoundingClientRect().top }] : [];
      });
      const atBottom = window.innerHeight + window.scrollY >= root.scrollHeight - 2;
      const next = currentSection(tops, line, { atBottom, atTop: window.scrollY <= 0, viewport: window.innerHeight, chosen: chosen.current });
      setCurrent(next);
      if (next !== chosen.current) chosen.current = undefined;
    };
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [nav, sections]);

  // Any other link to a section (the nurse's "Go to Credential", the quick jump) chooses it too, as a section link does.
  useEffect(() => {
    const onHash = () => {
      const id = window.location.hash.slice(1);
      if (!sections.some((section) => section.id === id)) return;
      chosen.current = id;
      setCurrent(id);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [sections]);

  // On a narrow phone the row of links scrolls sideways: keep the section being read in view. Only the row moves, never the page.
  useEffect(() => {
    const link = nav?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!nav || !link || nav.scrollWidth <= nav.clientWidth) return;
    // The bar is pinned (sticky), so it is the offset parent of its links.
    const left = link.offsetLeft;
    if (left < nav.scrollLeft || left + link.offsetWidth > nav.scrollLeft + nav.clientWidth) nav.scrollTo({ left: left - (nav.clientWidth - link.offsetWidth) / 2 });
  }, [nav, current]);

  return (
    <nav ref={setNav} className="sectionbar" aria-label="On this page">
      {sections.map((section) => (
        <a
          key={section.id}
          href={`#${section.id}`}
          aria-current={section.id === current ? "location" : undefined}
          onClick={() => {
            chosen.current = section.id;
            setCurrent(section.id);
          }}
        >
          {section.label}
        </a>
      ))}
    </nav>
  );
}
