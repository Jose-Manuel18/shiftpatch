"use client";

// The agency's page (DESIGN.md "Agency"): its shifts with the post form, its cancellations, its timesheets. One page, every
// task in view, no menu (AGENTS.md rule 32). The three sections share one counter, so a post or a cancel makes every list
// and count ask again.

import { Suspense, useCallback, useState } from "react";
import { localTime } from "@/lib/client/shift-time";
import { RolePage } from "@/components/shell/role-page";
import { SectionLinks } from "@/components/shell/section-links";
import { useSession } from "@/components/shell/session";
import { CancellationsSection } from "./cancellations-section";
import { ShiftsSection } from "./shifts-section";
import { TimesheetsSection } from "./timesheets-section";

const SECTIONS = [
  { id: "shifts", label: "Shifts" },
  { id: "cancellations", label: "Cancellations" },
  { id: "timesheets", label: "Timesheets" },
];

export function AgencyScreen() {
  const { user } = useSession();
  const [tick, setTick] = useState(0);
  const [updated, setUpdated] = useState<number | undefined>();
  const refreshAll = useCallback(() => setTick((current) => current + 1), []);
  // The page says when its lists were last fresh: the latest answer of any of them.
  const onLoaded = useCallback((at: number) => setUpdated((current) => (current === undefined || at > current ? at : current)), []);

  if (!user) return null;
  return (
    <RolePage
      role="agency"
      nav={<SectionLinks sections={SECTIONS} />}
      facts={
        <span>
          {updated !== undefined && (
            <>
              Updated <span className="mono">{localTime(new Date(updated))}</span>.{" "}
            </>
          )}
          Lists refresh every 15 seconds.
        </span>
      }
    >
      <Suspense fallback={null}>
        <ShiftsSection agencyId={user.id} tick={tick} refreshAll={refreshAll} onLoaded={onLoaded} />
        <CancellationsSection tick={tick} onLoaded={onLoaded} />
        <TimesheetsSection tick={tick} onLoaded={onLoaded} />
      </Suspense>
    </RolePage>
  );
}
