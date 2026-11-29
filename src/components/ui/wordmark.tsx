import Link from "next/link";

// The roster mark (DESIGN.md "The wordmark", task F17): a 3x3 duty roster in brand teal whose middle cell, the gap, is
// filled by a slightly larger patch in the open-shift blue. Colors come from CSS, so both themes work.
const CELLS = [
  [3, 3],
  [12.5, 3],
  [22, 3],
  [3, 12.5],
  [22, 12.5],
  [3, 22],
  [12.5, 22],
  [22, 22],
] as const;

export function Wordmark() {
  return (
    <Link className="wordmark" href="/">
      <span className="wordmark-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none">
          {CELLS.map(([x, y]) => (
            <rect key={`${x}-${y}`} className="wordmark-cell" x={x} y={y} width="7" height="7" rx="1" />
          ))}
          <rect className="wordmark-patch" x="11" y="11" width="10" height="10" rx="1.5" strokeWidth="1" />
        </svg>
      </span>
      <span className="wordmark-name">
        Shift<span className="wordmark-accent">Patch</span>
      </span>
    </Link>
  );
}
