"use client";

// The admin's page (DESIGN.md section 7, "Admin"): seven sections on one page, nothing behind a tab or a menu, so every test
// ID is in the page from the first paint (AGENTS.md rule 32). They share the page's sync: after an action every list asks again.
//
// The two lists the admin acts on keep the whole width: Shifts (cancel, select many) and Credentials (open the file, approve
// or reject). Under them the four records of what happened sit two by two on a wide desk (`.duo`): Cancellations beside
// the Audit log, Timesheets beside Emails. Under 1280 px, and on a phone, it is one column. The order in the page is the
// order it always had, at every width. People (F20), every person who signs in, closes the page at the whole width.

import { Suspense } from "react";
import { PageSyncProvider } from "@/components/list/sync";
import { Updated } from "@/components/list/updated";
import { RolePage } from "@/components/shell/role-page";
import { SectionLinks } from "@/components/shell/section-links";
import { AuditSection } from "./audit-section";
import { CancellationsSection } from "./cancellations-section";
import { CredentialsSection } from "./credentials-section";
import { EmailsSection } from "./emails-section";
import { PeopleSection } from "./people-section";
import { ShiftsSection } from "./shifts-section";
import { TimesheetsSection } from "./timesheets-section";

const SECTIONS = [
  { id: "shifts", label: "Shifts", search: "shifts" },
  { id: "credentials", label: "Credentials", search: "credentials" },
  { id: "cancellations", label: "Cancellations", search: "cancellations" },
  { id: "audit-log", label: "Audit log", search: "audit" },
  { id: "timesheets", label: "Timesheets", search: "times" },
  { id: "emails", label: "Emails", search: "emails" },
  { id: "people", label: "People", search: "people" },
] as const;

export function AdminPage() {
  return (
    <PageSyncProvider>
      <RolePage role="admin" facts={<Updated />} nav={<SectionLinks sections={SECTIONS} />}>
        <Suspense fallback={null}>
          <ShiftsSection />
          <CredentialsSection />
          <div className="duo duo-wide">
            <CancellationsSection />
            <AuditSection />
            <TimesheetsSection />
            <EmailsSection />
          </div>
          <PeopleSection />
        </Suspense>
      </RolePage>
    </PageSyncProvider>
  );
}
