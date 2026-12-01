"use client";

// Section 2 of the admin page: the credential uploads to review. It opens on `pending`, the admin's inbox. Each upload is
// opened and read, then approved or rejected one at a time: there is no bulk approve, because approving means somebody
// looked at the document (AGENTS.md rule 30).

import { useState } from "react";
import { api } from "@/lib/client/api";
import { canReview, REVIEW_MESSAGES, reviewSort, type ReviewDecision } from "@/lib/client/admin";
import { formatStamp } from "@/lib/client/shift-time";
import type { Credential } from "@/lib/client/types";
import { fetchList } from "@/lib/client/fetch-list";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { BarSpacer, CountText, ListBar, Pager, SearchField, StatusFilter } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { useMarked, usePageSync, useReportUpdated } from "@/components/list/sync";
import { DateWindowControl, WindowCount, useRecordsWindow } from "@/components/list/date-window";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { useAction } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/tag";
import { RecordLink } from "@/components/shifts/record-link";
import { TableFrame } from "./table-frame";

const STATUSES = ["pending", "approved", "rejected"] as const;

export const CREDENTIALS_LIST: ListConfig = {
  prefix: "credentials",
  filters: STATUSES,
  defaultFilter: "pending",
  // F20: no fixed default. Unsorted, the inbox reads oldest first and every other status newest first (`reviewSort`).
  defaultSort: "",
  sorts: ["createdAt", "expiresOn", "nurseName", "status"],
  defaultRows: 5,
};

/** On a nurse's own record page the list is that nurse's credentials, every status: the inbox default is the admin page's. */
const NURSE_CREDENTIALS_LIST: ListConfig = { ...CREDENTIALS_LIST, defaultFilter: undefined };

/** The credentials to review (the admin page), or one nurse's credentials (`nurseId`, on the nurse's record page). */
export function CredentialsSection({ nurseId }: { nurseId?: string } = {}) {
  const config = nurseId ? NURSE_CREDENTIALS_LIST : CREDENTIALS_LIST;
  const { state, href, go } = useListUrl(config);
  const { tick, refreshAll, mark } = usePageSync();

  const dates = useRecordsWindow("credentials");
  const scope: Record<string, string> = nurseId ? { nurseId } : {};
  const sort = reviewSort(state.filter, state.sort, nurseId);
  const query = { ...toApiQuery({ ...state, sort }, config), ...scope, ...dates.query, includeCounts: 1 };
  const list = useListData<Credential>({
    queryKey: JSON.stringify(query),
    refreshKey: tick,
    load: (signal) => fetchList<Credential>("/api/credentials", "credentials", query, signal),
  });
  useClampPage(list, state, go);
  // F20: the numbers beside the filter come in the same answer as the rows (`includeCounts=1`), not one request per status.
  const counts = list.counts;
  const marked = useMarked(list.rows.map((credential) => credential.id));

  useReportUpdated(list.updatedAt);

  function reviewed(id: string, ok: boolean) {
    if (ok) mark(id);
    refreshAll();
  }

  return (
    <Section id="credentials" title="Credentials" hint="Open the file, then approve or reject. Only an approved credential lets a nurse claim.">
      <ListBar label="Credentials" filters={Number(state.filter !== (config.defaultFilter ?? ALL)) + Number(dates.on)}>
        <StatusFilter
          label="Filter credentials by status"
          current={state.filter}
          href={(filter) => href({ filter })}
          items={[...STATUSES.map((status) => ({ value: status, label: status, count: counts?.[status] })), { value: ALL, label: "all", count: counts?.[ALL] }]}
        />
        <SearchField name="credentials.q" label="Search credentials" placeholder={nurseId ? "Search file name" : "Search nurse or file name"} value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <DateWindowControl prefix="credentials" kind="records" label="credentials, by upload date" window={dates.window} go={dates.go} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={dates.range} />} />
        <Pager state={state} total={list.total} label="credentials" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
      </ListBar>
      <TableFrame busy={list.refreshing}>
        <table className="tt">
          <thead>
            <tr>
              {nurseId ? <th scope="col">Credential</th> : <SortHeader field="nurseName" label="Nurse" current={sort} onSort={(next) => go({ sort: next })} />}
              <th scope="col">File</th>
              <SortHeader field="expiresOn" label="Expires" current={sort} onSort={(next) => go({ sort: next })} />
              <SortHeader field="createdAt" label="Uploaded" current={sort} onSort={(next) => go({ sort: next })} />
              <SortHeader field="status" label="Status" current={sort} onSort={(next) => go({ sort: next })} />
              <th scope="col">
                <span className="sr-only">Review</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((credential) => (
              <tr key={credential.id} className={marked.has(credential.id) ? "is-new" : undefined}>
                <td>
                  {nurseId ? (
                    <RecordLink kind="credential" id={credential.id}>
                      <span className="mono">{credential.id}</span>
                    </RecordLink>
                  ) : (
                    <>
                      <RecordLink kind="nurse" id={credential.nurseId}>
                        {credential.nurseName}
                      </RecordLink>
                      <span className="sub mono">
                        {credential.nurseId} ·{" "}
                        <RecordLink kind="credential" id={credential.id}>
                          {credential.id}
                        </RecordLink>
                      </span>
                    </>
                  )}
                </td>
                <td>
                  {/* The file route is private. A plain link sends the session cookie, so it opens for the admin and for nobody else. */}
                  {credential.hasFile ? (
                    <a href={`/api/credentials/${credential.id}/file`} target="_blank" rel="noopener">
                      {credential.fileName ?? "Open file"}
                    </a>
                  ) : (
                    <span className="muted">No file (seed data)</span>
                  )}
                </td>
                <td className="m strong">{credential.expiresOn}</td>
                <td className="m">
                  <time dateTime={credential.createdAt}>{formatStamp(credential.createdAt)}</time>
                </td>
                <td>
                  <Tag>{credential.status}</Tag>
                </td>
                <td className="act">{canReview(credential) && <ReviewButtons id={credential.id} nurse={credential.nurseName} onDone={reviewed} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
      <ListBody
        data={list}
        subject="credentials"
        noun={state.filter === ALL ? "credentials" : `${state.filter} credentials`}
        q={state.q}
        searchHint="Search finds a nurse's name or id, or a file name."
        filtered={state.filter !== ALL && (nurseId !== undefined || state.filter !== "pending")}
        dated={dates.dated}
        empty={
          state.filter === "pending" && !nurseId
            ? { title: "Nothing to review.", text: "A new upload from a nurse shows here." }
            : { title: "No credentials yet.", text: "A nurse's upload shows here, then waits for review." }
        }
        skeleton={<SkeletonRows widths={[7, 9, 5, 8, 4]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        {null}
      </ListBody>
    </Section>
  );
}

/** "Approve" and "Reject": one click each, no dialog. Success is a fixed line, a refusal is the server's own words. */
export function ReviewButtons({ id, nurse, onDone }: { id: string; nurse: string; onDone: (id: string, ok: boolean) => void }) {
  const { run, busy, active } = useAction();
  const [deciding, setDeciding] = useState<ReviewDecision | undefined>();

  async function review(decision: ReviewDecision) {
    if (active()) return;
    setDeciding(decision);
    const result = await run(() => api.post(`/api/credentials/${id}/review`, { decision }), REVIEW_MESSAGES[decision]);
    onDone(id, result !== undefined);
  }

  return (
    <>
      <Button busy={busy && deciding === "approved"} onClick={() => review("approved")} aria-label={`Approve ${id}, ${nurse}`}>
        Approve
      </Button>{" "}
      <Button variant="danger" busy={busy && deciding === "rejected"} onClick={() => review("rejected")} aria-label={`Reject ${id}, ${nurse}`}>
        Reject
      </Button>
    </>
  );
}
