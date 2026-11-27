"use client";

import { nextSort, sortDirection } from "@/lib/client/list-state";
import { SortIcon } from "@/components/ui/icons";

const SORT_WORDS = { ascending: "sorted ascending", descending: "sorted descending" } as const;

/**
 * A sortable column heading: a button. In a table the heading cell carries `aria-sort`. A shift list is a list, not a table,
 * and `aria-sort` means nothing on a `<span>`: there the button says the state itself ("Date, sorted ascending").
 * Only fields the API can sort by get one.
 */
export function SortHeader({ field, label, current, onSort, numeric, as: Tag = "th" }: { field: string; label: string; current: string; onSort: (sort: string) => void; numeric?: boolean; as?: "th" | "span" }) {
  const direction = sortDirection(current, field);
  return (
    <Tag className={numeric ? "num" : undefined} data-sort={direction} {...(Tag === "th" ? { scope: "col", "aria-sort": direction } : {})}>
      <button className="sort" type="button" onClick={() => onSort(nextSort(current, field))}>
        {label}
        {Tag === "span" && direction && <span className="sr-only">, {SORT_WORDS[direction]}</span>}
        <SortIcon />
      </button>
    </Tag>
  );
}
