"use client";

// Section 1 of the admin page: every shift from every agency, latest date first (DESIGN.md "Admin"). One page at a time from
// the server, with its counts per status, the status badge (with the `cancelled` mark of PENDING.md item 3), the nurse's
// name from the directory, the cancel pair on filled rows, and a box on each filled row to cancel several at once.
//
// The same table is the "Shifts held" of a nurse's page and the "Shifts" of an agency's page (`scope`): the server's own
// filters (`claimedBy`, the agency's list and counts) do the narrowing, never the browser.

import { Fragment } from "react";
import { api } from "@/lib/client/api";
import { badgeWords, reopenedShiftIds } from "@/lib/client/admin";
import type { BulkOutcome } from "@/lib/client/bulk-cancel";
import { hasWindow, localToday, resolveWindow, windowQuery, windowText } from "@/lib/client/date-window";
import { fetchList } from "@/lib/client/fetch-list";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { formatShiftLength, shiftSpan, weekday } from "@/lib/client/shift-time";
import type { Shift, ShiftCounts } from "@/lib/client/types";
import { BarSpacer, CountText, ListBar, Pager, SearchField, StatusFilter } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { DateWindowControl, WindowCount, useDateWindow } from "@/components/list/date-window";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { useMarked, usePageSync, useReportUpdated } from "@/components/list/sync";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { useNow } from "@/components/list/use-now";
import { PersonName, usePeople } from "@/components/shell/names";
import { CancelPair } from "@/components/shifts/cancel-pair";
import { RecordLink } from "@/components/shifts/record-link";
import { BulkBar, SelectAllBox, SelectBox, rowClass, useSelection } from "@/components/shifts/selection";
import { ShiftId } from "@/components/shifts/shift-cells";
import { Tag } from "@/components/ui/tag";
import { TableFrame } from "./table-frame";

/** Every shift (the admin page), one agency's shifts, or the shifts one nurse holds (the record pages). */
export type ShiftsScope = { kind: "all" } | { kind: "agency"; id: string } | { kind: "nurse"; id: string };

const ALL_SORTS = ["id", "date", "role", "agencyName", "status"] as const;

export const SHIFTS_LIST: ListConfig = {
  prefix: "shifts",
  filters: ["open", "filled"],
  defaultSort: "-date",
  sorts: ALL_SORTS,
  defaultRows: 25,
};

/** An agency's own list has no `agencyName` sort (every row is the same agency), and a nurse's shifts are all filled. */
function configFor(scope: ShiftsScope): ListConfig {
  if (scope.kind === "agency") return { ...SHIFTS_LIST, sorts: ALL_SORTS.filter((field) => field !== "agencyName") };
  if (scope.kind === "nurse") return { ...SHIFTS_LIST, filters: [], sorts: ALL_SORTS.filter((field) => field !== "status") };
  return SHIFTS_LIST;
}

/** A shift and whether a cancel reopened it. */
type ShiftRow = Shift & { reopened: boolean };

type Counts = { counts: ShiftCounts; total: number };

const COPY: Record<ShiftsScope["kind"], { title: string; hint: string; search: string; noun: string; empty: { title: string; text: string } }> = {
  all: {
    title: "Shifts",
    hint: "Every shift from every agency.",
    search: "Search agency, role or shift id",
    noun: "shifts",
    empty: { title: "No shifts yet.", text: "They appear here as agencies post them." },
  },
  agency: {
    title: "Shifts",
    hint: "Every shift this agency posted.",
    search: "Search role or shift id",
    noun: "shifts",
    empty: { title: "No shifts posted yet.", text: "They appear here as this agency posts them." },
  },
  nurse: {
    title: "Shifts held",
    hint: "Every shift this nurse holds. A cancel opens it again.",
    search: "Search agency, role or shift id",
    noun: "shifts",
    empty: { title: "This nurse holds no shifts.", text: "A shift they claim shows here." },
  },
};

export function ShiftsSection({ scope = { kind: "all" } }: { scope?: ShiftsScope }) {
  const config = configFor(scope);
  const copy = COPY[scope.kind];
  const { state, href, go } = useListUrl(config);
  const dates = useDateWindow("shifts", "shifts");
  const { tick, refreshAll, mark } = usePageSync();
  const now = useNow();

  const query = toApiQuery(state, config);
  const listPath = scope.kind === "agency" ? `/api/agencies/${scope.id}/shifts` : "/api/shifts";
  const scopeQuery = scope.kind === "nurse" ? { claimedBy: scope.id } : {};
  const queryKey = JSON.stringify([listPath, scopeQuery, query, dates.window, tick]);
  // The selection is this page of this query. While rows are ticked the list does not refresh under them.
  const selection = useSelection(JSON.stringify([listPath, scopeQuery, query, dates.window]));

  const list = useListData<ShiftRow>({
    queryKey,
    paused: selection.selected.size > 0,
    load: async (signal) => {
      const { rows, total } = await fetchList<Shift>(listPath, "shifts", { ...query, ...scopeQuery, ...windowQuery(dates.window, localToday()) }, signal);
      // An open shift that a cancel reopened carries `cancelled` too: one call for the open ids on this page.
      const reopened = await reopenedShiftIds(
        rows.filter((shift) => shift.status === "open").map((shift) => shift.id),
        (params) => api.get("/api/cancellations", params, { signal }),
      );
      return { rows: rows.map((shift) => ({ ...shift, reopened: reopened.has(shift.id) })), total };
    },
  });
  useClampPage(list, state, go);

  // The numbers beside the filter, for the same dates as the list (B15). A nurse's shifts have no status filter, so no counts.
  const countsPath = scope.kind === "agency" ? `/api/agencies/${scope.id}/shifts/counts` : "/api/shifts/counts";
  const counts = useListData<Counts>({
    queryKey: JSON.stringify([countsPath, dates.window, tick]),
    load: async (signal) => {
      if (scope.kind === "nurse") return { rows: [], total: 0 };
      const { data } = await api.get<Counts>(countsPath, windowQuery(dates.window, localToday()), { signal });
      return { rows: [data], total: 1 };
    },
  });
  const summary = counts.rows[0];

  useReportUpdated(list.updatedAt);

  const people = usePeople(list.rows.map((shift) => shift.claimedBy));
  const marked = useMarked(list.rows.map((shift) => shift.id));
  const filledIds = list.rows.filter((shift) => shift.status === "filled").map((shift) => shift.id);
  const picked = list.rows.filter((shift) => shift.status === "filled" && selection.selected.has(shift.id));
  const range = resolveWindow(dates.window, localToday(now));
  const showAll = () => dates.go({ dates: "", from: "", to: "" });
  const showAgency = scope.kind !== "agency";
  const showNurse = scope.kind !== "nurse";

  function cancelled(shiftId: string, ok: boolean) {
    if (ok) mark(shiftId);
    refreshAll();
  }

  function bulkDone(outcome: BulkOutcome) {
    mark(...outcome.results.filter((result) => result.ok).map((result) => result.id));
    selection.clear();
    refreshAll();
  }

  return (
    <Section id="shifts" title={copy.title} hint={copy.hint}>
      {picked.length > 0 ? (
        <BulkBar shifts={picked} now={now} onDone={bulkDone} onClear={selection.clear} />
      ) : (
        <ListBar label={copy.title}>
          {scope.kind !== "nurse" && (
            <StatusFilter
              label="Filter shifts by status"
              current={state.filter}
              href={(filter) => href({ filter })}
              items={[
                { value: ALL, label: "all", count: summary?.total },
                { value: "open", label: "open", count: summary?.counts.open },
                { value: "filled", label: "filled", count: summary?.counts.filled },
              ]}
            />
          )}
          <SearchField name="shifts.q" label="Search shifts" placeholder={copy.search} value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
          <DateWindowControl prefix="shifts" kind="shifts" label="shifts" window={dates.window} go={dates.go} />
          {summary && summary.counts.cancelled > 0 && scope.kind === "all" && (
            <a className="reopened" href="#cancellations">
              <span className="mono">{summary.counts.cancelled}</span> reopened by a cancel
            </a>
          )}
          {summary && summary.counts.cancelled > 0 && scope.kind === "agency" && (
            <span className="reopened">
              <span className="mono">{summary.counts.cancelled}</span> reopened by a cancel
            </span>
          )}
          <BarSpacer />
          <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={range} />} />
          <Pager state={state} total={list.total} label="shifts" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
        </ListBar>
      )}
      <TableFrame busy={list.refreshing}>
        <table className="tt tt-dense" data-testid="admin-dashboard-shift-table">
          <thead>
            <tr>
              <th scope="col" className="check">
                <SelectAllBox pageIds={filledIds} selection={selection} label="Select every filled shift on this page" />
              </th>
              <SortHeader field="date" label="Date" current={state.sort} onSort={(sort) => go({ sort })} />
              <th scope="col">Time</th>
              <SortHeader field="role" label="Role" current={state.sort} onSort={(sort) => go({ sort })} />
              {showAgency && <SortHeader field="agencyName" label="Agency" current={state.sort} onSort={(sort) => go({ sort })} />}
              {scope.kind === "nurse" ? <th scope="col">Status</th> : <SortHeader field="status" label="Status" current={state.sort} onSort={(sort) => go({ sort })} />}
              {showNurse && <th scope="col">Nurse</th>}
              <SortHeader field="id" label="Shift" current={state.sort} onSort={(sort) => go({ sort })} />
              <th scope="col">
                <span className="sr-only">Cancel</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((shift) => {
              const { minutes, endsNextDay } = shiftSpan(shift.startTime, shift.endTime);
              return (
                <tr key={shift.id} className={rowClass(marked.has(shift.id), selection.selected.has(shift.id))}>
                  <td className="check">{shift.status === "filled" && <SelectBox shiftId={shift.id} selection={selection} />}</td>
                  <td className="m">
                    <span className="dow">{weekday(shift.date)}</span>
                    <span className="strong">{shift.date}</span>
                  </td>
                  <td className="m">
                    {shift.startTime} – {shift.endTime}
                    {endsNextDay && (
                      <span className="plus" title="Ends the next day">
                        +1
                      </span>
                    )}
                    <span className="dur">{formatShiftLength(minutes)}</span>
                  </td>
                  <td className="strong">{shift.role}</td>
                  {showAgency && (
                    <td className="name">
                      <RecordLink kind="agency" id={shift.agencyId}>
                        {shift.agencyName}
                      </RecordLink>
                    </td>
                  )}
                  <td>
                    <span className="badge" data-testid="admin-shift-status-badge">
                      {badgeWords(shift.status, shift.reopened).map((word, index) => (
                        <Fragment key={word}>
                          {index > 0 && " "}
                          <Tag>{word}</Tag>
                        </Fragment>
                      ))}
                    </span>
                  </td>
                  {showNurse && (
                    <td className="name">{shift.claimedBy ? <PersonName id={shift.claimedBy} people={people} kind="nurse" /> : <span className="muted">Nobody yet</span>}</td>
                  )}
                  <td className="m">
                    <ShiftId id={shift.id} />
                  </td>
                  <td className="act">{shift.status === "filled" && <CancelPair shiftId={shift.id} date={shift.date} startTime={shift.startTime} now={now} onDone={cancelled} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableFrame>
      <ListBody
        data={list}
        subject="shifts"
        noun={state.filter === ALL ? copy.noun : `${state.filter} ${copy.noun}`}
        q={state.q}
        searchHint={scope.kind === "all" ? "Search finds an agency, a role or a shift id." : "Search finds a role or a shift id."}
        filtered={state.filter !== ALL}
        dated={hasWindow(range) ? { text: windowText(range) ?? "", onShowAll: showAll } : undefined}
        empty={copy.empty}
        skeleton={<SkeletonRows widths={[2, 7, 8, 2, 7, 4, 6, 3]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        {null}
      </ListBody>
    </Section>
  );
}
