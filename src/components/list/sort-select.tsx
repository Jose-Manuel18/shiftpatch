"use client";

/**
 * The sort as a select, in the list's bar. A table sorts by its column headings on a desk, so there the select is for a phone
 * only, where the headings are hidden. A list with no headings at any width (the nurse's shift lists) passes `always`.
 */
export function SortSelect({ label, name, value, options, onSort, always }: { label: string; name: string; value: string; options: { value: string; label: string }[]; onSort: (sort: string) => void; always?: boolean }) {
  return (
    <label className={always ? "bar-more" : "only-phone bar-more"}>
      <span className="sr-only">Sort {label}</span>
      <select className="select" name={name} value={value} onChange={(event) => onSort(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
