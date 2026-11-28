"use client";

// The pinned bar above a list (DESIGN.md "The bar above"): status filter, search, then on the right the count, rows per
// page, the paging arrows and the section's one main button. Paging lives here, never under the list.

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { PAGE_SIZES, formatCount, pageCount, showingParts, type ListState } from "@/lib/client/list-state";
import { FilterIcon, NextIcon, PrevIcon, SearchIcon } from "@/components/ui/icons";

/**
 * The bar itself: a plain `surface` strip that pins under the banner while its section is on screen.
 *
 * On a phone a bar with `filters` is compact (DESIGN.md "The bar on a phone"): a "Filters" button, the search, the paging
 * arrows, then the count and the section's main button. Everything marked `bar-more` (status filter, dates, sort, rows) waits
 * behind the button. Opened, the bar shows it all and stops pinning, so the open filters scroll away with the list instead of
 * covering it. `filters` is how many of them are narrowing the list right now; the button says so. On a desk nothing changes.
 */
export function ListBar({ children, label, filters }: { children: ReactNode; label?: string; filters?: number }) {
  const bar = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const collapsible = filters !== undefined;

  // Opened while pinned, the bar goes back to its place above the list, which may be off screen: bring it into view.
  useLayoutEffect(() => {
    const node = bar.current;
    if (!open || !node) return;
    const top = node.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight / 2) node.scrollIntoView({ block: "start" });
  }, [open]);

  return (
    <div
      ref={bar}
      className="toolbar"
      role="group"
      aria-label={label}
      data-collapsible={collapsible || undefined}
      data-open={open || undefined}
      onKeyDown={(event) => {
        // Escape closes the open filters, unless a field has its own use for the key (a search field clears, a date picker shuts).
        if (event.key !== "Escape" || !open || event.target instanceof HTMLInputElement) return;
        event.preventDefault();
        setOpen(false);
        toggle.current?.focus();
      }}
    >
      {collapsible && (
        <button
          ref={toggle}
          type="button"
          className="btn bar-toggle"
          aria-expanded={open}
          // "Filters 2" is read as "Filters, 2 on". The name still starts with the word on the button.
          aria-label={filters > 0 ? `Filters, ${filters} on` : undefined}
          onClick={() => setOpen((current) => !current)}
        >
          <FilterIcon />
          <span className="bar-toggle-word">Filters</span>
          {filters > 0 && <span className="n">{filters}</span>}
        </button>
      )}
      {children}
    </div>
  );
}

export const BarSpacer = () => <span className="grow" />;

export type FilterItem = { value: string; label: string; count?: number };

/** A row of links, each a word and its count. The current one is `aria-current`. Counts come from the server. */
export function StatusFilter({ label, items, current, href }: { label: string; items: FilterItem[]; current: string; href: (value: string) => string }) {
  return (
    <nav className="filters bar-more" aria-label={label}>
      {items.map((item) => (
        <Link key={item.value} href={href(item.value)} scroll={false} aria-current={item.value === current ? "true" : undefined}>
          {item.label}
          {item.count !== undefined && <span className="n">{formatCount(item.count)}</span>}
        </Link>
      ))}
    </nav>
  );
}

const SEARCH_DELAY_MS = 300;

/** Asks the server 300 ms after typing stops. Enter asks at once. The server does the searching, never the browser. */
export function SearchField({ name, label, placeholder, value, onSearch }: { name: string; label: string; placeholder?: string; value: string; onSearch: (q: string) => void }) {
  const [text, setText] = useState(value);
  const [urlSeen, setUrlSeen] = useState(value);
  const [timer, setTimer] = useState<number | undefined>();
  const [pushed, setPushed] = useState(value);
  const onSearchRef = useRef(onSearch);
  useEffect(() => {
    onSearchRef.current = onSearch;
  });

  // A search still waiting for its 300 ms must not fire after the list is gone.
  useEffect(() => () => window.clearTimeout(timer), [timer]);

  // The address changed from outside (Back, "Clear search", a new tab): show what it says. Our own push is not outside.
  if (value !== urlSeen) {
    setUrlSeen(value);
    if (value !== pushed) {
      setText(value);
      setPushed(value);
    }
  }

  function search(next: string) {
    window.clearTimeout(timer);
    setTimer(undefined);
    setPushed(next.trim());
    onSearchRef.current(next);
  }

  return (
    <label className="search">
      <span className="sr-only">{label}</span>
      <SearchIcon />
      <input
        className="input"
        type="search"
        name={name}
        placeholder={placeholder}
        value={text}
        maxLength={100}
        autoComplete="off"
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          window.clearTimeout(timer);
          setTimer(window.setTimeout(() => search(next), SEARCH_DELAY_MS));
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            search(text);
          }
        }}
      />
    </label>
  );
}

/** "Showing 26–50 of 6,002", the total from `X-Total-Count`. Always shown. `suffix` names a date window: ", dated 2026-11-23 to 2026-11-29". */
export function CountText({ state, shown, total, suffix }: { state: Pick<ListState, "page" | "rows">; shown: number; total: number; suffix?: ReactNode }) {
  const parts = showingParts((state.page - 1) * state.rows, shown, total);
  return (
    <span className="count">
      Showing <b>{parts.range}</b> of <b>{parts.total}</b>
      {suffix}
    </span>
  );
}

/**
 * "Rows" and the arrows appear only when the list has more than one page. The arrows are links, so a page has an address.
 * On the first and the last page one arrow goes away: when it was the one just used, focus moves to the other, so a keyboard
 * does not fall back to the top of the page.
 */
export function Pager({ state, total, href, onRows, label }: { state: ListState; total: number; href: (page: number) => string; onRows: (rows: number) => void; label: string }) {
  const pages = pageCount(total, state.rows);
  const arrows = useRef<HTMLSpanElement>(null);
  const used = useRef(false);

  useEffect(() => {
    if (!used.current) return;
    used.current = false;
    const node = arrows.current;
    if (node && !node.contains(document.activeElement)) node.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
  }, [state.page, pages]);

  if (pages <= 1) return null;
  const use = () => {
    used.current = arrows.current?.contains(document.activeElement) ?? false;
  };
  return (
    <>
      <label className="bar-more">
        <span className="sr-only">Rows per page, {label}</span>
        <select className="select" name="rows" value={state.rows} onChange={(event) => onRows(Number(event.target.value))}>
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size} rows
            </option>
          ))}
        </select>
      </label>
      <span className="pager" ref={arrows}>
        {state.page > 1 ? (
          <Link className="btn btn-icon" href={href(state.page - 1)} scroll={false} aria-label={`Previous page of ${label}`} rel="prev" onClick={use}>
            <PrevIcon />
          </Link>
        ) : (
          <span className="btn btn-icon" aria-hidden="true" style={{ visibility: "hidden" }} />
        )}
        {state.page < pages ? (
          <Link className="btn btn-icon" href={href(state.page + 1)} scroll={false} aria-label={`Next page of ${label}`} rel="next" onClick={use}>
            <NextIcon />
          </Link>
        ) : (
          <span className="btn btn-icon" aria-hidden="true" style={{ visibility: "hidden" }} />
        )}
      </span>
    </>
  );
}
