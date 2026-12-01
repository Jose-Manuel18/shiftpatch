"use client";

// The pinned bar above a list (DESIGN.md "The bar above"): status filter, search, then on the right the count, rows per
// page, the paging arrows and the section's one main button. Paging lives here, never under the list.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { PAGE_SIZES, compactCount, formatCount, jumpTarget, pageCount, pageItems, showingParts, type ListState } from "@/lib/client/list-state";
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

/**
 * A row of links, each a word and its count. The current one is `aria-current`. Counts come from the server. F20: a count of
 * 10,000 or more is short (`12.4k`) so a half-page bar keeps one line; the exact number is the link's tooltip and is read out.
 */
export function StatusFilter({ label, items, current, href }: { label: string; items: FilterItem[]; current: string; href: (value: string) => string }) {
  return (
    <nav className="filters bar-more" aria-label={label}>
      {items.map((item) => {
        const exact = item.count === undefined ? undefined : formatCount(item.count);
        const short = item.count === undefined ? undefined : compactCount(item.count);
        return (
          <Link
            key={item.value}
            href={href(item.value)}
            scroll={false}
            aria-current={item.value === current ? "true" : undefined}
            title={short !== exact ? `${item.label}: ${exact}` : undefined}
            aria-label={short !== exact ? `${item.label}, ${exact}` : undefined}
          >
            {item.label}
            {short !== undefined && <span className="n">{short}</span>}
          </Link>
        );
      })}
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

/**
 * F20: " · 84.5 h total" after a timesheet count: the hours of every line the search and dates match, from `X-Total-Hours`, not
 * only this page. Nothing until the server has said.
 */
export function HoursTotal({ hours }: { hours: number | undefined }) {
  if (hours === undefined) return null;
  return (
    <>
      {" · "}
      <b>{formatCount(Number(hours.toFixed(2)))} h</b> total
    </>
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
 * F20: "Rows" and the page links are always there, even with one page, so a person always sees where they are and how many
 * rows a page holds. Previous and next arrows, the page numbers (`1 … 4 5 6 … 2,000`, the current one `aria-current="page"` in
 * ink), and from 8 pages a "Go to page" field (Enter goes, the number is kept inside `1..pages`). Every page has an address, so
 * the arrows and numbers are links. An arrow with nowhere to go is drawn muted and is not a stop.
 *
 * Focus is never stranded: when the link just used goes away (the first or last page, or the number that is now the current
 * page), focus moves to the current page's number, or to the arrow that is left.
 *
 * On a phone the numbers give way to the arrows alone (the count says where you are), and "Rows", "Go to page" and the pager of
 * a one-page list wait behind "Filters", so the pinned bar keeps the height DESIGN.md "The bar on a phone" gives it.
 */
export function Pager({ state, total, href, onRows, label }: { state: ListState; total: number; href: (page: number) => string; onRows: (rows: number) => void; label: string }) {
  const pages = pageCount(total, state.rows);
  const page = Math.min(state.page, pages);
  const nav = useRef<HTMLElement>(null);
  const used = useRef(false);
  const router = useRouter();
  const jumpId = useId();
  const [jump, setJump] = useState("");

  useEffect(() => {
    if (!used.current) return;
    used.current = false;
    const node = nav.current;
    if (!node || node.contains(document.activeElement)) return;
    const visible = (element: HTMLElement | null) => element !== null && element.offsetParent !== null;
    const current = node.querySelector<HTMLElement>('[aria-current="page"]');
    const target = visible(current) ? current : node.querySelector<HTMLElement>("a[rel=next], a[rel=prev]");
    target?.focus({ preventScroll: true });
  }, [state.page, pages]);

  const use = () => {
    used.current = nav.current?.contains(document.activeElement) ?? false;
  };
  const arrow = (to: number, rel: "prev" | "next") => {
    const Icon = rel === "prev" ? PrevIcon : NextIcon;
    const name = `${rel === "prev" ? "Previous" : "Next"} page of ${label}`;
    if (to < 1 || to > pages) {
      return (
        <span className="btn btn-icon is-off" aria-hidden="true">
          <Icon />
        </span>
      );
    }
    return (
      <Link className="btn btn-icon" href={href(to)} scroll={false} aria-label={name} rel={rel} onClick={use}>
        <Icon />
      </Link>
    );
  };

  return (
    <>
      <label className="bar-more pager-rows">
        <span className="sr-only">Rows per page, {label}</span>
        <select className="select" name="rows" value={state.rows} onChange={(event) => onRows(Number(event.target.value))}>
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size} rows
            </option>
          ))}
        </select>
      </label>
      {/* On a phone a list of one page keeps its pager behind "Filters", so the pinned bar stays one short row. */}
      <nav className={pages <= 1 ? "pager bar-more" : "pager"} ref={nav} aria-label={`Pages of ${label}`}>
        {arrow(page - 1, "prev")}
        <span className="pager-pages">
          {pageItems(page, pages).map((item, i) =>
            item === "gap" ? (
              <span key={`gap-${i}`} className="pager-gap" aria-hidden="true">
                …
              </span>
            ) : item === page ? (
              <span key={item} className="pager-n" aria-current="page" tabIndex={-1} aria-label={`Page ${formatCount(item)} of ${formatCount(pages)}, ${label}`}>
                {formatCount(item)}
              </span>
            ) : (
              <Link key={item} className="pager-n" href={href(item)} scroll={false} aria-label={`Page ${formatCount(item)} of ${label}`} onClick={use}>
                {formatCount(item)}
              </Link>
            ),
          )}
        </span>
        {arrow(page + 1, "next")}
      </nav>
      {pages > 7 && (
        <form
          className="bar-more pager-jump"
          onSubmit={(event) => {
            event.preventDefault();
            const target = jumpTarget(jump, pages);
            if (target === undefined) return;
            setJump("");
            if (target !== page) router.push(href(target), { scroll: false });
          }}
        >
          <label htmlFor={jumpId} className="sr-only">
            Go to page, {label}, 1 to {formatCount(pages)}
          </label>
          <input
            id={jumpId}
            className="input"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            name="page"
            autoComplete="off"
            placeholder="Page"
            value={jump}
            onChange={(event) => setJump(event.target.value.replace(/[^0-9]/g, "").slice(0, 7))}
          />
        </form>
      )}
    </>
  );
}
