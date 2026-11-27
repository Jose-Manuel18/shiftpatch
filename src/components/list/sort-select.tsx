"use client";

/** The sort as a select, for a phone, where the column headings are hidden (DESIGN.md "Nurse": sorting moves to a select in the bar). */
export function SortSelect({ label, name, value, options, onSort }: { label: string; name: string; value: string; options: { value: string; label: string }[]; onSort: (sort: string) => void }) {
  return (
    <label className="only-phone bar-more">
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
