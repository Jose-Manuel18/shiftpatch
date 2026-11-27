"use client";

import { Suspense } from "react";
import { PageSyncProvider } from "@/components/list/sync";
import { RolePage } from "@/components/shell/role-page";
import { SectionLinks } from "@/components/shell/section-links";
import { CredentialSection } from "./credential-section";
import { MyShifts } from "./my-shifts";
import { OpenShifts } from "./open-shifts";
import { Standing } from "./standing";
import { Timesheets } from "./timesheets";

const SECTIONS = [
  { id: "open-shifts", label: "Open shifts", search: "open" },
  { id: "my-shifts", label: "My shifts" },
  { id: "credential", label: "Credential" },
  { id: "timesheets", label: "Timesheets", search: "times" },
] as const;

/**
 * The nurse's page (DESIGN.md section 7, "Nurse"): four sections on one page, nothing behind a tab or a menu, so every test ID
 * is in the page from the first paint. They share one thing: after any action every list asks again.
 */
export function NursePage() {
  return (
    <PageSyncProvider>
      <RolePage
        role="nurse"
        facts={<Standing />}
        nav={<SectionLinks sections={SECTIONS} />}
      >
        {/* The lists keep their state in the address, which needs a boundary above `useSearchParams`. */}
        <Suspense fallback={null}>
          <OpenShifts />
          <MyShifts />
          <CredentialSection />
          <Timesheets />
        </Suspense>
      </RolePage>
    </PageSyncProvider>
  );
}
