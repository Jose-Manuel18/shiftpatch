import Link from "next/link";

export function Wordmark() {
  return (
    <Link className="wordmark" href="/">
      <span className="wordmark-mark" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </span>
      <span className="wordmark-name">ShiftPatch</span>
    </Link>
  );
}
