"use client";

// The agency's page (DESIGN.md "Agency"): its shifts with the post form, its cancellations, its timesheets. One page, every
// task in view, no menu (AGENTS.md rule 32). The three sections share the page's sync, so a post or a cancel makes every
// list and count ask again.
//
// Shifts is the coordinator's work, so it keeps the whole width. The two records of what happened (cancellations, hours)
// sit side by side under it on a desk (`.duo`) and one under the other on a phone, in the same order.

import { Suspense } from "react";
import { PageSyncProvider } from "@/components/list/sync";
import { Updated } from "@/components/list/updated";
import { RolePage } from "@/components/shell/role-page";
import { SectionLinks } from "@/components/shell/section-links";
import { useSession } from "@/components/shell/session";
import { CancellationsSection } from "./cancellations-section";
import { ShiftsSection } from "./shifts-section";
import { TimesheetsSection } from "./timesheets-section";

const SECTIONS = [
  { id: "shifts", label: "Shifts", search: "shifts" },
  { id: "cancellations", label: "Cancellations", search: "cancellations" },
  { id: "timesheets", label: "Timesheets", search: "times" },
];

export function AgencyScreen() {
  const { user } = useSession();
  if (!user) return null;
  return (
    <PageSyncProvider>
      <RolePage role="agency" facts={<Updated />} nav={<SectionLinks sections={SECTIONS} />}>
        <Suspense fallback={null}>
          <ShiftsSection agencyId={user.id} />
          <div className="duo duo-wide">
            <CancellationsSection />
            <TimesheetsSection />
          </div>
        </Suspense>
      </RolePage>
    </PageSyncProvider>
  );
}
