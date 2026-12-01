"use client";

// "Export CSV" (README, "CSV export"). F20: a file of more than 5,000 lines takes a moment to build and may be large, so the
// button asks once, inline, as Delete does: "Export CSV" turns into "Download 12,400 rows" and "Keep". Escape or "Keep" puts it
// back. A smaller file downloads at once. The download itself is a plain link, so the session cookie goes with it.

import { useEffect, useRef, useState } from "react";
import { formatCount } from "@/lib/client/list-state";
import { Button } from "@/components/ui/button";
import { DownloadIcon } from "@/components/ui/icons";

/** Above this many rows the export asks before it starts. */
export const LARGE_EXPORT_ROWS = 5_000;

export function ExportButton({ href, total, onDownload }: { href: string; total: number; onDownload: () => void }) {
  const [asking, setAsking] = useState(false);
  const confirmRef = useRef<HTMLAnchorElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (asking) confirmRef.current?.focus();
    else if (returnFocus.current) startRef.current?.focus();
    returnFocus.current = false;
  }, [asking]);

  if (total <= LARGE_EXPORT_ROWS) {
    return (
      <a className="btn" href={href} onClick={onDownload}>
        <DownloadIcon />
        Export CSV
      </a>
    );
  }

  if (!asking) {
    return (
      <Button ref={startRef} onClick={() => setAsking(true)} aria-label={`Export CSV, ${formatCount(total)} rows`}>
        <DownloadIcon />
        Export CSV
      </Button>
    );
  }

  const keep = () => {
    returnFocus.current = true;
    setAsking(false);
  };
  return (
    <span
      className="delete-ask"
      role="group"
      aria-label={`Export ${formatCount(total)} rows?`}
      onKeyDown={(event) => {
        if (event.key === "Escape") keep();
      }}
    >
      <a
        ref={confirmRef}
        className="btn btn-primary"
        href={href}
        onClick={() => {
          onDownload();
          setAsking(false);
        }}
      >
        <DownloadIcon />
        Download {formatCount(total)} rows
      </a>
      <Button variant="quiet" onClick={keep}>
        Keep
      </Button>
    </span>
  );
}
