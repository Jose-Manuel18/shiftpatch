"use client";

import { localTime } from "@/lib/client/shift-time";
import { usePageSync } from "./sync";

/** "Updated 14:07:19. Lists refresh every 15 seconds." The time is the viewer's clock (DESIGN.md "Fresh data"). */
export function Updated() {
  const { updated } = usePageSync();
  return (
    <span>
      {updated !== undefined && (
        <>
          Updated <span className="mono">{localTime(new Date(updated))}</span>.{" "}
        </>
      )}
      Lists refresh every 15 seconds.
    </span>
  );
}
