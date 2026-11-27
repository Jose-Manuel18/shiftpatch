"use client";

import { nextSort, sortDirection } from "@/lib/client/list-state";
import { SortIcon } from "@/components/ui/icons";

/** A sortable column heading: a button, with `aria-sort` on the heading cell. Only fields the API can sort by get one. */
export function SortHeader({ field, label, current, onSort, numeric, as: Tag = "th" }: { field: string; label: string; current: string; onSort: (sort: string) => void; numeric?: boolean; as?: "th" | "span" }) {
  return (
    <Tag className={numeric ? "num" : undefined} aria-sort={sortDirection(current, field)} {...(Tag === "th" ? { scope: "col" } : {})}>
      <button className="sort" type="button" onClick={() => onSort(nextSort(current, field))}>
        {label}
        <SortIcon />
      </button>
    </Tag>
  );
}
