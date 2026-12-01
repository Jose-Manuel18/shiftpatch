"use client";

// A shift's own page, `/shifts/[id]`, for any role (DESIGN.md "Record pages"). It loads alone from `GET /api/shifts/:id`, so a
// link pasted into a message opens it. It is a place to look: the action it offers (claim, or the cancel pair) is the same
// action, with the same test ID, as on the role page, and no task lives only here.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense } from "react";
import { api } from "@/lib/client/api";
import { fetchList } from "@/lib/client/fetch-list";
import { toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { auditHref, canDeleteShift, fetchShift, holderOf, shiftAction, shiftSubtitle } from "@/lib/client/records";
import { homeFor } from "@/lib/client/session";
import { formatShiftLength, formatStamp, shiftSpan, weekday } from "@/lib/client/shift-time";
import type { Cancellation, Shift } from "@/lib/client/types";
import { BarSpacer, CountText, ListBar, Pager } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { PageSyncProvider, usePageSync } from "@/components/list/sync";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { useJumpSections } from "@/components/shell/quick-jump";
import { PersonName, usePeople } from "@/components/shell/names";
import { useSession } from "@/components/shell/session";
import { DeleteShiftButton } from "@/components/shifts/delete-button";
import { ClaimButton, SyncedCancelPair } from "@/components/shifts/page-actions";
import { RecordLink } from "@/components/shifts/record-link";
import { Tag } from "@/components/ui/tag";
import { TableFrame } from "@/components/admin/table-frame";
import { BackLink, RecordGate } from "./record-frame";
import { useRecord } from "./use-record";
import { NextDay } from "@/components/shifts/shift-cells";

export function ShiftPage({ id }: { id: string }) {
  return (
    <PageSyncProvider>
      <Suspense fallback={null}>
        <ShiftRecord id={id} />
      </Suspense>
    </PageSyncProvider>
  );
}

const SECTIONS = [
  { id: "facts", label: "Shift" },
  { id: "cancellations", label: "Cancellations" },
];

const CANCELLATIONS: ListConfig = { prefix: "cancellations", defaultSort: "-createdAt", sorts: ["createdAt", "reason"], defaultRows: 5 };

function ShiftRecord({ id }: { id: string }) {
  useJumpSections(SECTIONS);
  const shift = useRecord<Shift>((signal) => fetchShift(id, (path) => api.get(path, undefined, { signal })), id);
  return (
    <RecordGate state={shift} subject="shift">
      {(record) => <ShiftBody shift={record} />}
    </RecordGate>
  );
}

function ShiftBody({ shift }: { shift: Shift }) {
  const { user } = useSession();
  const { tick, refreshAll } = usePageSync();
  const router = useRouter();
  const { state, href, go } = useListUrl(CANCELLATIONS);

  // The table's page, and the newest cancellation on its own (it names who held the shift last and why it reopened).
  const query = { ...toApiQuery(state, CANCELLATIONS), shiftId: shift.id };
  const list = useListData<Cancellation>({
    queryKey: JSON.stringify(query),
    refreshKey: tick,
    load: (signal) => fetchList<Cancellation>("/api/cancellations", "cancellations", query, signal),
  });
  useClampPage(list, state, go);
  // F20: on its first page, newest first (the default), the table's first row already is the newest cancellation, so the
  // separate request is only made when the table shows another page or another order.
  const tableHasLatest = state.page === 1 && (state.sort === "" || state.sort === "-createdAt");
  const latestList = useListData<Cancellation>({
    queryKey: JSON.stringify([shift.id, tableHasLatest]),
    refreshKey: tick,
    load: (signal) =>
      tableHasLatest ? Promise.resolve({ rows: [], total: 0 }) : fetchList<Cancellation>("/api/cancellations", "cancellations", { shiftId: shift.id, limit: 1 }, signal),
  });
  const latest = tableHasLatest ? list.rows[0] : latestList.rows[0];

  const people = usePeople([shift.claimedBy, latest?.previousNurseId, ...list.rows.flatMap((row) => [row.previousNurseId, row.cancelledBy])]);
  if (!user) return null;

  const action = shiftAction(shift, user);
  const holder = holderOf(shift, latest);
  const { minutes, endsNextDay } = shiftSpan(shift.startTime, shift.endTime);
  const holdsId = holder.kind === "held" || holder.kind === "last" ? holder.id : undefined;

  return (
    <>
      <BackLink />
      <div className="record-head">
        <h1 className="mono">{shift.id}</h1>
        <span className="badge" data-testid="admin-shift-status-badge">
          <Tag>{shift.status}</Tag>
        </span>
        <p>{shiftSubtitle(shift, latest)}</p>
      </div>

      <div className="toolbar record-bar" role="group" aria-label="Shift actions">
        {action.kind === "claim" && <ClaimButton shift={shift} />}
        {action.kind === "cancel" && <SyncedCancelPair shift={shift} preset={action.preset} />}
        {action.kind === "none" && <span className="count">{action.text}</span>}
        {canDeleteShift(shift, user) && (
          <DeleteShiftButton
            shiftId={shift.id}
            // Deleted: the page has nothing left to show, so back to the list, where the banner says so. Refused: show the truth here.
            onDone={(_, deleted) => (deleted ? router.push(homeFor(user.role)) : refreshAll())}
          />
        )}
        <BarSpacer />
        {user.role === "admin" && (
          <Link className="btn" href={auditHref(shift.id)}>
            Audit rows that mention {shift.id}
          </Link>
        )}
      </div>

      <div className="record">
        <Section id="facts" title="Shift">
          <dl className="factlist">
            <dt>Date</dt>
            <dd>
              <span className="dow">{weekday(shift.date)}</span>
              <span className="mono strong">{shift.date}</span>
            </dd>
            <dt>Time</dt>
            <dd>
              <span className="mono">
                {shift.startTime} – {shift.endTime}
              </span>
              {endsNextDay && (
                <NextDay />
              )}
              <span className="dur">{formatShiftLength(minutes)}</span>
            </dd>
            <dt>Role</dt>
            <dd>
              <strong>{shift.role}</strong>
            </dd>
            <dt>Agency</dt>
            <dd>
              <RecordLink kind="agency" id={shift.agencyId}>
                {shift.agencyName}
              </RecordLink>{" "}
              <span className="mono muted">{shift.agencyId}</span>
            </dd>
            <dt>Status</dt>
            <dd>
              <span className="mono">{shift.status}</span>
            </dd>
            <dt>Held by</dt>
            <dd>
              {holder.kind === "nobody" && "Nobody"}
              {holder.kind === "last" && "Nobody. Last held by "}
              {holdsId && (
                <>
                  <PersonName id={holdsId} people={people} kind="nurse" />
                  {people(holdsId) && <span className="mono muted"> {holdsId}</span>}
                </>
              )}
            </dd>
          </dl>
        </Section>

        <Section id="cancellations" title="Cancellations" hint="Each time this shift was cancelled, newest first.">
          <ListBar label="Cancellations">
            <BarSpacer />
            <CountText state={state} shown={list.rows.length} total={list.total} />
            <Pager state={state} total={list.total} label="cancellations" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
          </ListBar>
          <TableFrame busy={list.refreshing}>
            <table className="tt">
              <thead>
                <tr>
                  <SortHeader field="createdAt" label="Cancelled at" current={state.sort} onSort={(sort) => go({ sort })} />
                  <SortHeader field="reason" label="Reason" current={state.sort} onSort={(sort) => go({ sort })} />
                  <th scope="col">Nurse who held it</th>
                  <th scope="col">Cancelled by</th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="m">
                      <time dateTime={row.createdAt}>{formatStamp(row.createdAt)}</time>
                    </td>
                    <td>
                      <Tag>{row.reason}</Tag>
                    </td>
                    <td>
                      <PersonName id={row.previousNurseId} people={people} kind="nurse" />
                    </td>
                    <td>
                      <PersonName id={row.cancelledBy} people={people} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFrame>
          <ListBody
            data={list}
            subject="cancellations"
            noun="cancellations"
            q=""
            filtered={false}
            empty={{ title: "No cancellations.", text: "Nobody you may see has cancelled this shift." }}
            skeleton={<SkeletonRows widths={[9, 4, 7, 6]} />}
            onClearSearch={() => undefined}
            onRetry={list.reload}
          >
            {null}
          </ListBody>
        </Section>
      </div>
    </>
  );
}
