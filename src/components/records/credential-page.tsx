"use client";

// A credential's own page, `/credentials/[id]`, for the nurse it belongs to and the admin (DESIGN.md "Record pages"). It loads
// alone from `GET /api/credentials/:id`, so a link opens it in a new tab. It says what the list row cannot: whether it lets
// claims through and up to which shift date, who reviewed it and when, and why a seed credential has no file. The admin's
// approve and reject are the same buttons as in the Credentials list; no task lives only here.

import Link from "next/link";
import { Suspense } from "react";
import { api } from "@/lib/client/api";
import { canReview } from "@/lib/client/admin";
import { localToday } from "@/lib/client/date-window";
import { auditHref, credentialCover, credentialFile, credentialReview, fetchCredential } from "@/lib/client/records";
import { formatStamp } from "@/lib/client/shift-time";
import type { Credential } from "@/lib/client/types";
import { CredentialFileView } from "@/components/admin/credential-preview";
import { ReviewButtons } from "@/components/admin/review-buttons";
import { BarSpacer } from "@/components/list/list-bar";
import { Section } from "@/components/list/section";
import { PageSyncProvider, usePageSync } from "@/components/list/sync";
import { PersonName, usePeople } from "@/components/shell/names";
import { useSession } from "@/components/shell/session";
import { RecordLink } from "@/components/shifts/record-link";
import { Tag } from "@/components/ui/tag";
import { BackLink, RecordGate } from "./record-frame";
import { useRecord } from "./use-record";

export function CredentialPage({ id }: { id: string }) {
  return (
    <PageSyncProvider>
      <Suspense fallback={null}>
        <CredentialRecord id={id} />
      </Suspense>
    </PageSyncProvider>
  );
}

function CredentialRecord({ id }: { id: string }) {
  const credential = useRecord<Credential>((signal) => fetchCredential(id, (path) => api.get(path, undefined, { signal })), `credential:${id}`);
  return (
    <RecordGate state={credential} subject="credential">
      {(record) => <CredentialBody credential={record} />}
    </RecordGate>
  );
}

function CredentialBody({ credential }: { credential: Credential }) {
  const { user } = useSession();
  const { refreshAll } = usePageSync();
  const review = credentialReview(credential);
  const people = usePeople([review.kind === "reviewed" ? review.by : undefined]);
  if (!user) return null;

  const today = localToday();
  const cover = credentialCover(credential, today);
  const file = credentialFile(credential);
  const expired = credential.expiresOn < today;
  const isAdmin = user.role === "admin";

  return (
    <>
      <BackLink />
      <div className="record-head">
        <h1 className="mono">{credential.id}</h1>
        <span className="badge">
          <Tag>{credential.status}</Tag>
        </span>
        <p>
          {isAdmin ? `${credential.nurseName}'s credential.` : "Your credential."} {cover.text}
        </p>
      </div>

      <div className="toolbar record-bar" role="group" aria-label="Credential actions">
        {file.kind === "file" && (
          // The file route is private. A plain link sends the session cookie, so it opens for the owner and the admin only.
          <a className="btn" href={`/api/credentials/${encodeURIComponent(credential.id)}/file`} target="_blank" rel="noopener">
            Open file
          </a>
        )}
        {isAdmin && canReview(credential) && <ReviewButtons id={credential.id} nurse={credential.nurseName} onDone={refreshAll} />}
        <BarSpacer />
        {isAdmin && (
          <Link className="btn" href={auditHref(credential.id)}>
            Audit rows that mention {credential.id}
          </Link>
        )}
      </div>

      <div className="record">
        <Section id="facts" title="Credential">
          <dl className="factlist">
            <dt>Nurse</dt>
            <dd>
              <RecordLink kind="nurse" id={credential.nurseId}>
                {credential.nurseName}
              </RecordLink>{" "}
              <span className="mono muted">{credential.nurseId}</span>
            </dd>
            <dt>Expires</dt>
            <dd>
              <span className="mono strong">{credential.expiresOn}</span> {expired && <Tag tone="bad">expired</Tag>}
              <span className="dur">Counts through that day</span>
            </dd>
            <dt>File</dt>
            <dd>
              {file.kind === "file" ? (
                <a href={`/api/credentials/${encodeURIComponent(credential.id)}/file`} target="_blank" rel="noopener">
                  {file.name}
                </a>
              ) : (
                <span className="muted">{file.text}</span>
              )}
            </dd>
            <dt>Status</dt>
            <dd>
              <span className="mono">{credential.status}</span>
            </dd>
            <dt>Review</dt>
            <dd>
              {review.kind === "waiting" && "Waiting for an admin to open the file and approve or reject it."}
              {review.kind === "seed" && "Approved in the seed data. Nobody reviewed it in the app."}
              {review.kind === "reviewed" && (
                <>
                  {review.decision} by <PersonName id={review.by} people={people} />
                  {review.at && (
                    <>
                      {" "}
                      on <time dateTime={review.at} className="mono">{formatStamp(review.at)}</time>
                    </>
                  )}
                </>
              )}
            </dd>
            <dt>{file.kind === "seed" ? "Loaded" : "Uploaded"}</dt>
            <dd>
              <time dateTime={credential.createdAt} className="mono">
                {formatStamp(credential.createdAt)}
              </time>
            </dd>
          </dl>
        </Section>
        {/* The admin reads the document here before approving it (task F22). The nurse knows their own file and keeps the link. */}
        {isAdmin && file.kind === "file" && (
          <Section id="file" title="File" hint="The file as the nurse sent it. Open file saves it or opens it in the browser's own viewer.">
            <CredentialFileView credential={credential} />
          </Section>
        )}
      </div>
    </>
  );
}
