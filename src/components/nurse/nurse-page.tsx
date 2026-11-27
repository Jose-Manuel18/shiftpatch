"use client";

import { Suspense } from "react";
import { RolePage } from "@/components/shell/role-page";
import { CredentialSection } from "./credential-section";
import { MyShifts } from "./my-shifts";
import { OpenShifts } from "./open-shifts";
import { Standing } from "./standing";
import { NurseSyncProvider } from "./sync";
import { Timesheets } from "./timesheets";

const SECTIONS = [
  { id: "open-shifts", label: "Open shifts" },
  { id: "my-shifts", label: "My shifts" },
  { id: "credential", label: "Credential" },
  { id: "timesheets", label: "Timesheets" },
] as const;

/**
 * The nurse's page (DESIGN.md section 7, "Nurse"): four sections on one page, nothing behind a tab or a menu, so every test ID
 * is in the page from the first paint. They share one thing: after any action every list asks again.
 */
export function NursePage() {
  return (
    <NurseSyncProvider>
      <RolePage
        role="nurse"
        facts={<Standing />}
        nav={
          <nav className="onpage" aria-label="On this page">
            {SECTIONS.map((section) => (
              <a key={section.id} href={`#${section.id}`}>
                {section.label}
              </a>
            ))}
          </nav>
        }
      >
        {/* The lists keep their state in the address, which needs a boundary above `useSearchParams`. */}
        <Suspense fallback={null}>
          <OpenShifts />
          <MyShifts />
          <CredentialSection />
          <Timesheets />
        </Suspense>
      </RolePage>
    </NurseSyncProvider>
  );
}
