"use client";

import { Suspense } from "react";
import { PageSyncProvider } from "@/components/list/sync";
import { RolePage } from "@/components/shell/role-page";
import { SectionLinks } from "@/components/shell/section-links";
import { CredentialSection } from "./credential-section";
import { MyShifts } from "./my-shifts";
import { OpenShifts } from "./open-shifts";
import { StandingLine, StandingNotice, useStanding } from "./standing";
import { Timesheets } from "./timesheets";

// The order a nurse reads in: what I hold, what I can pick up, whether I am cleared, what I worked.
const SECTIONS = [
  { id: "my-shifts", label: "My shifts", search: "mine" },
  { id: "open-shifts", label: "Open shifts", search: "open" },
  { id: "credential", label: "Credential" },
  { id: "timesheets", label: "Timesheets", search: "times" },
] as const;

/**
 * The nurse's page (DESIGN.md section 7, "Nurse"): four sections on one page, nothing behind a tab or a menu, so every test ID
 * is in the page from the first paint. They share one thing: after any action every list asks again.
 *
 * On a desk the sections sit two by two (`.duo`): My shifts beside Open shifts, so a claim is seen moving from one to the
 * other, then Credential beside Timesheets. On a phone they are one column, in the same order. The order on screen is the
 * order in the page at every width.
 */
export function NursePage() {
  return (
    <PageSyncProvider>
      <NurseSections />
    </PageSyncProvider>
  );
}

function NurseSections() {
  const standing = useStanding();
  return (
    <RolePage
      role="nurse"
      facts={standing && <StandingLine standing={standing} />}
      notice={standing && <StandingNotice standing={standing} />}
      nav={<SectionLinks sections={SECTIONS} />}
    >
      {/* The lists keep their state in the address, which needs a boundary above `useSearchParams`. */}
      <Suspense fallback={null}>
        <div className="duo">
          <MyShifts />
          <OpenShifts />
          <CredentialSection />
          <Timesheets />
        </div>
      </Suspense>
    </RolePage>
  );
}
