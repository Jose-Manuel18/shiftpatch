"use client";

// The admin's page (DESIGN.md section 7, "Admin"): five sections on one page, nothing behind a tab or a menu, so every test
// ID is in the page from the first paint (AGENTS.md rule 32). They share one thing: after an action every list asks again.

import { Suspense } from "react";
import { localTime } from "@/lib/client/shift-time";
import { RolePage } from "@/components/shell/role-page";
import { AuditSection } from "./audit-section";
import { CancellationsSection } from "./cancellations-section";
import { CredentialsSection } from "./credentials-section";
import { ShiftsSection } from "./shifts-section";
import { AdminSyncProvider, useAdminSync } from "./sync";
import { TimesheetsSection } from "./timesheets-section";

const SECTIONS = [
  { id: "shifts", label: "Shifts" },
  { id: "credentials", label: "Credentials" },
  { id: "cancellations", label: "Cancellations" },
  { id: "audit-log", label: "Audit log" },
  { id: "timesheets", label: "Timesheets" },
] as const;

/** "Updated 14:07:19. Lists refresh every 15 seconds." The time is the viewer's clock. */
function Updated() {
  const { updated } = useAdminSync();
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

export function AdminPage() {
  return (
    <AdminSyncProvider>
      <RolePage
        role="admin"
        facts={<Updated />}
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
        <Suspense fallback={null}>
          <ShiftsSection />
          <CredentialsSection />
          <CancellationsSection />
          <AuditSection />
          <TimesheetsSection />
        </Suspense>
      </RolePage>
    </AdminSyncProvider>
  );
}
