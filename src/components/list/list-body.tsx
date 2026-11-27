"use client";

// What a list shows in each state (DESIGN.md "States of every list"): skeleton on the first load, the old rows dimmed
// while refreshing, a teaching empty state, an empty state for a search, and a failed state in the list (not in the
// banner, because no action was taken).

import type { ReactNode } from "react";
import type { ListData } from "@/lib/client/list-data";
import { Button } from "@/components/ui/button";

export type EmptyCopy = { title: string; text: string; action?: ReactNode };

type Props<Row> = {
  data: ListData<Row>;
  /** The rows, drawn by the screen (`<ul class="shifts">`, a `<table>`). */
  children: ReactNode;
  /** The list's own skeleton rows, in its own columns. `SkeletonRows` for the plain case. */
  skeleton: ReactNode;
  /** Plural, as in "These shifts did not load." */
  subject: string;
  empty: EmptyCopy;
  /** Why a search or filter finds nothing, as in "No open shifts match “icu”." `noun` is "open shifts". */
  noun: string;
  q: string;
  searchHint?: string;
  filtered: boolean;
  /** The date window's own words ("dated 2026-11-26"), when one is on. An empty list then says so, and offers "Show all dates". */
  windowText?: string;
  onShowAllDates?: () => void;
  onClearSearch: () => void;
  onRetry: () => void;
};

export function ListBody<Row>({ data, children, skeleton, subject, empty, noun, q, searchHint, filtered, windowText, onShowAllDates, onClearSearch, onRetry }: Props<Row>) {
  if (data.phase === "loading") return <div className="list-body" aria-busy="true">{skeleton}</div>;

  if (data.phase === "failed" && data.rows.length === 0) {
    return (
      <div className="empty" role="alert">
        <strong>These {subject} did not load.</strong>
        <p>The server answered: {data.error}</p>
        <Button onClick={onRetry}>Try again</Button>
      </div>
    );
  }

  if (data.rows.length === 0) {
    if (q.trim() !== "") {
      return (
        <div className="empty">
          <strong>
            No {noun} match “{q.trim()}”.
          </strong>
          {searchHint && <p>{searchHint}</p>}
          <Button onClick={onClearSearch}>Clear search</Button>
        </div>
      );
    }
    if (windowText && onShowAllDates) {
      return (
        <div className="empty">
          <strong>
            No {noun} {windowText}.
          </strong>
          <Button onClick={onShowAllDates}>Show all dates</Button>
        </div>
      );
    }
    if (filtered) {
      return (
        <div className="empty">
          <strong>No {noun}.</strong>
          <p>Nothing here has that status yet.</p>
        </div>
      );
    }
    return (
      <div className="empty">
        <strong>{empty.title}</strong>
        <p>{empty.text}</p>
        {empty.action}
      </div>
    );
  }

  return (
    <>
      {data.phase === "failed" && (
        <p className="stale-note" role="alert">
          This list could not refresh. The server answered: {data.error}{" "}
          <Button variant="quiet" onClick={onRetry}>
            Try again
          </Button>
        </p>
      )}
      <div className="list-body" aria-busy={data.refreshing || undefined}>
        {children}
      </div>
    </>
  );
}

/** Three skeleton rows in a list's own columns. `widths` are rem, one per column. */
export function SkeletonRows({ widths, rows = 3 }: { widths: number[]; rows?: number }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: rows }, (_, row) => (
        <div className="skeleton-row" key={row}>
          {widths.map((width, column) => (
            <span className="skeleton" key={column} style={{ width: `${width + ((row + column) % 3) * 0.75}rem` }} />
          ))}
        </div>
      ))}
    </div>
  );
}
