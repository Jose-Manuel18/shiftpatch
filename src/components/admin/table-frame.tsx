import type { ReactNode } from "react";
import { ScrollX } from "@/components/list/scroll-x";

/**
 * A table's own box: it scrolls sideways on a phone and never moves the page, and it dims while the list refreshes. The table
 * is always in the page, with its test ID, and the loading, empty and failed states sit under its heading row (`ListBody`).
 */
export function TableFrame({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <ScrollX>
      <div className="list-body" aria-busy={busy || undefined}>
        {children}
      </div>
    </ScrollX>
  );
}
