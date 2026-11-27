"use client";

// The pinned bar above a list (DESIGN.md "The bar above"): status filter, search, then on the right the count, rows per
// page, the paging arrows and the section's one main button. Paging lives here, never under the list.

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { PAGE_SIZES, formatCount, pageCount, showingParts, type ListState } from "@/lib/client/list-state";
import { NextIcon, PrevIcon, SearchIcon } from "@/components/ui/icons";

/** The bar itself: a plain `surface` strip that pins under the banner while its section is on screen. */
export function ListBar({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="toolbar" role="group" aria-label={label}>
      {children}
    </div>
  );
}

export const BarSpacer = () => <span className="grow" />;

export type FilterItem = { value: string; label: string; count?: number };

/** A row of links, each a word and its count. The current one is `aria-current`. Counts come from the server. */
export function StatusFilter({ label, items, current, href }: { label: string; items: FilterItem[]; current: string; href: (value: string) => string }) {
  return (
    <nav className="filters" aria-label={label}>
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
    onSearch(next);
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

/** "Showing 26–50 of 6,002", the total from `X-Total-Count`. Always shown. `window` names the date window: "Showing 2 of 2, dated 2026-11-26". */
export function CountText({ state, shown, total, window }: { state: Pick<ListState, "page" | "rows">; shown: number; total: number; window?: string }) {
  const parts = showingParts((state.page - 1) * state.rows, shown, total);
  return (
    <span className="count" aria-live="polite">
      Showing <b>{parts.range}</b> of <b>{parts.total}</b>
      {window && `, ${window}`}
    </span>
  );
}

/** "Rows" and the arrows appear only when the list has more than one page. The arrows are links, so a page has an address. */
export function Pager({ state, total, href, onRows, label }: { state: ListState; total: number; href: (page: number) => string; onRows: (rows: number) => void; label: string }) {
  const pages = pageCount(total, state.rows);
  if (pages <= 1) return null;
  return (
    <>
      <label>
        <span className="sr-only">Rows per page, {label}</span>
        <select className="select" name="rows" value={state.rows} onChange={(event) => onRows(Number(event.target.value))}>
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size} rows
            </option>
          ))}
        </select>
      </label>
      <span className="pager">
        {state.page > 1 ? (
          <Link className="btn btn-icon" href={href(state.page - 1)} scroll={false} aria-label={`Previous page of ${label}`} rel="prev">
            <PrevIcon />
          </Link>
        ) : (
          <span className="btn btn-icon" aria-hidden="true" style={{ visibility: "hidden" }} />
        )}
        {state.page < pages ? (
          <Link className="btn btn-icon" href={href(state.page + 1)} scroll={false} aria-label={`Next page of ${label}`} rel="next">
            <NextIcon />
          </Link>
        ) : (
          <span className="btn btn-icon" aria-hidden="true" style={{ visibility: "hidden" }} />
        )}
      </span>
    </>
  );
}
