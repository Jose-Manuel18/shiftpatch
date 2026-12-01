"use client";

// A nurse's page, `/nurses/[id]`, and an agency's page, `/agencies/[id]`: the admin's (DESIGN.md "Record pages"; `guardRoute` sends
// anyone else to their own page). Each is built from the admin page's own sections, narrowed by the server (`claimedBy`,
// `nurseId`, `agencyId`, the agency's own list and counts), so nothing is loaded whole and nothing is rebuilt.

import { Suspense } from "react";
import { api } from "@/lib/client/api";
import { fetchPerson } from "@/lib/client/records";
import type { Person } from "@/lib/client/directory";
import { CancellationsSection } from "@/components/admin/cancellations-section";
import { CredentialsSection } from "@/components/admin/credentials-section";
import { ShiftsSection } from "@/components/admin/shifts-section";
import { TimesheetsSection } from "@/components/admin/timesheets-section";
import { PageSyncProvider } from "@/components/list/sync";
import { Updated } from "@/components/list/updated";
import { Standing } from "@/components/nurse/standing";
import { SectionLinks } from "@/components/shell/section-links";
import { BackLink, RecordGate } from "./record-frame";
import { useRecord } from "./use-record";

const NURSE_SECTIONS = [
  { id: "credentials", label: "Credentials", search: "credentials" },
  { id: "shifts", label: "Shifts held", search: "shifts" },
  { id: "cancellations", label: "Cancellations", search: "cancellations" },
  { id: "timesheets", label: "Timesheets", search: "times" },
] as const;

const AGENCY_SECTIONS = [
  { id: "shifts", label: "Shifts", search: "shifts" },
  { id: "cancellations", label: "Cancellations", search: "cancellations" },
  { id: "timesheets", label: "Timesheets", search: "times" },
] as const;

export function NurseRecordPage({ id }: { id: string }) {
  return (
    <PageSyncProvider>
      <Suspense fallback={null}>
        <NurseRecord id={id} />
      </Suspense>
    </PageSyncProvider>
  );
}

function NurseRecord({ id }: { id: string }) {
  const nurse = useRecord<Person>((signal) => fetchPerson(id, "nurse", (path, query) => api.get(path, query, { signal })), `nurse:${id}`);
  return (
    <RecordGate state={nurse} subject="nurse">
      {(person) => (
        <>
          <BackLink />
          <div className="page-head record-title">
            <h1>{person.name}</h1>
            <p className="facts">
              <span className="mono">{person.id}</span>
              <Standing nurseId={person.id} anchor="#credentials" />
            </p>
          </div>
          <SectionLinks sections={NURSE_SECTIONS} />
          <CredentialsSection nurseId={person.id} />
          <ShiftsSection scope={{ kind: "nurse", id: person.id }} />
          {/* F20: the shifts this nurse held and lost to a cancel, why, and who cancelled. */}
          <CancellationsSection scope={{ nurseId: person.id }} />
          <TimesheetsSection scope={{ nurseId: person.id }} />
        </>
      )}
    </RecordGate>
  );
}

export function AgencyRecordPage({ id }: { id: string }) {
  return (
    <PageSyncProvider>
      <Suspense fallback={null}>
        <AgencyRecord id={id} />
      </Suspense>
    </PageSyncProvider>
  );
}

function AgencyRecord({ id }: { id: string }) {
  const agency = useRecord<Person>((signal) => fetchPerson(id, "agency", (path, query) => api.get(path, query, { signal })), `agency:${id}`);
  return (
    <RecordGate state={agency} subject="agency">
      {(person) => (
        <>
          <BackLink />
          <div className="page-head record-title">
            <h1>{person.name}</h1>
            <p className="facts">
              <span className="mono">{person.id}</span>
              <Updated />
            </p>
          </div>
          <SectionLinks sections={AGENCY_SECTIONS} />
          <ShiftsSection scope={{ kind: "agency", id: person.id }} />
          {/* F20: every cancel of one of this agency's shifts. */}
          <CancellationsSection scope={{ agencyId: person.id }} />
          <TimesheetsSection scope={{ agencyId: person.id }} />
        </>
      )}
    </RecordGate>
  );
}
