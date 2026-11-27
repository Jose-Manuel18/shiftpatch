"use client";

// The admin's page (DESIGN.md section 7, "Admin"): six sections on one page, nothing behind a tab or a menu, so every test
// ID is in the page from the first paint (AGENTS.md rule 32). They share the page's sync: after an action every list asks again.

import { Suspense } from "react";
import { PageSyncProvider } from "@/components/list/sync";
import { Updated } from "@/components/list/updated";
import { RolePage } from "@/components/shell/role-page";
import { SectionLinks } from "@/components/shell/section-links";
import { AuditSection } from "./audit-section";
import { CancellationsSection } from "./cancellations-section";
import { CredentialsSection } from "./credentials-section";
import { EmailsSection } from "./emails-section";
import { ShiftsSection } from "./shifts-section";
import { TimesheetsSection } from "./timesheets-section";

const SECTIONS = [
  { id: "shifts", label: "Shifts", search: "shifts" },
  { id: "credentials", label: "Credentials", search: "credentials" },
  { id: "cancellations", label: "Cancellations", search: "cancellations" },
  { id: "audit-log", label: "Audit log", search: "audit" },
  { id: "timesheets", label: "Timesheets", search: "times" },
  { id: "emails", label: "Emails", search: "emails" },
] as const;

export function AdminPage() {
  return (
    <PageSyncProvider>
      <RolePage role="admin" facts={<Updated />} nav={<SectionLinks sections={SECTIONS} />}>
        <Suspense fallback={null}>
          <ShiftsSection />
          <CredentialsSection />
          <CancellationsSection />
          <AuditSection />
          <TimesheetsSection />
          <EmailsSection />
        </Suspense>
      </RolePage>
    </PageSyncProvider>
  );
}
