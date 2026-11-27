"use client";

// Section 1 of the admin page: every shift from every agency, latest date first (DESIGN.md "Admin"). One page at a time from
// the server, with its counts per status, the status badge (with the `cancelled` mark of PENDING.md item 3), the nurse's
// name from the directory, and the cancel pair on filled rows.

import { Fragment, useEffect } from "react";
import { api } from "@/lib/client/api";
import { badgeWords, reopenedShiftIds } from "@/lib/client/admin";
import { hasWindow, localToday, resolveWindow, windowQuery, windowText } from "@/lib/client/date-window";
import { fetchList } from "@/lib/client/fetch-list";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { formatLength, shiftSpan, weekday } from "@/lib/client/shift-time";
import type { Shift, ShiftCounts } from "@/lib/client/types";
import { BarSpacer, CountText, ListBar, Pager, SearchField, StatusFilter } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { DateWindowControl, WindowCount, useDateWindow } from "@/components/list/date-window";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { useChanged } from "@/components/list/use-changed";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { useNow } from "@/components/list/use-now";
import { PersonName, useNames } from "@/components/shell/names";
import { CancelPair } from "@/components/shifts/cancel-pair";
import { ShiftId } from "@/components/shifts/shift-cells";
import { Tag } from "@/components/ui/tag";
import { TableFrame } from "./table-frame";
import { useAdminSync } from "./sync";

export const SHIFTS_LIST: ListConfig = {
  prefix: "shifts",
  filters: ["open", "filled"],
  defaultSort: "-date",
  sorts: ["id", "date", "role", "agencyName", "status"],
  defaultRows: 25,
};

/** A shift and whether a cancel reopened it. */
type ShiftRow = Shift & { reopened: boolean };

type Counts = { counts: ShiftCounts; total: number };

export function ShiftsSection() {
  const { state, href, go } = useListUrl(SHIFTS_LIST);
  const dates = useDateWindow("shifts", "shifts");
  const { tick, refreshAll, loaded } = useAdminSync();
  const { changed, mark } = useChanged();
  const now = useNow();

  const query = toApiQuery(state, SHIFTS_LIST);
  const queryKey = JSON.stringify([query, dates.window, tick]);

  const list = useListData<ShiftRow>({
    queryKey,
    load: async (signal) => {
      const { rows, total } = await fetchList<Shift>("/api/shifts", "shifts", { ...query, ...windowQuery(dates.window, localToday()) }, signal);
      // An open shift that a cancel reopened carries `cancelled` too: one call for the open ids on this page.
      const reopened = await reopenedShiftIds(
        rows.filter((shift) => shift.status === "open").map((shift) => shift.id),
        (params) => api.get("/api/cancellations", params, { signal }),
      );
      return { rows: rows.map((shift) => ({ ...shift, reopened: reopened.has(shift.id) })), total };
    },
  });
  useClampPage(list, state, go);

  // The numbers beside the filter, for the same dates as the list (B15).
  const counts = useListData<Counts>({
    queryKey: JSON.stringify([dates.window, tick]),
    load: async (signal) => {
      const { data } = await api.get<Counts>("/api/shifts/counts", windowQuery(dates.window, localToday()), { signal });
      return { rows: [data], total: 1 };
    },
  });
  const summary = counts.rows[0];

  const { updatedAt } = list;
  useEffect(() => {
    if (updatedAt !== undefined) loaded(updatedAt);
  }, [updatedAt, loaded]);

  const nameOf = useNames(list.rows.map((shift) => shift.claimedBy));
  const range = resolveWindow(dates.window, localToday(now));
  const showAll = () => dates.go({ dates: "", from: "", to: "" });

  function cancelled(shiftId: string, ok: boolean) {
    if (ok) mark(shiftId);
    refreshAll();
  }

  return (
    <Section id="shifts" title="Shifts" hint="Every shift from every agency.">
      <ListBar label="Shifts">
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
        <SearchField name="shifts.q" label="Search shifts" placeholder="Search agency, role or shift id" value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <DateWindowControl prefix="shifts" kind="shifts" label="shifts" window={dates.window} go={dates.go} />
        {summary && summary.counts.cancelled > 0 && (
          <a className="reopened" href="#cancellations">
            <span className="mono">{summary.counts.cancelled}</span> reopened by a cancel
          </a>
        )}
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={range} />} />
        <Pager state={state} total={list.total} label="shifts" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
      </ListBar>
      <TableFrame busy={list.refreshing}>
        <table className="tt tt-dense" data-testid="admin-dashboard-shift-table">
          <thead>
            <tr>
              <SortHeader field="date" label="Date" current={state.sort} onSort={(sort) => go({ sort })} />
              <th scope="col">Time</th>
              <SortHeader field="role" label="Role" current={state.sort} onSort={(sort) => go({ sort })} />
              <SortHeader field="agencyName" label="Agency" current={state.sort} onSort={(sort) => go({ sort })} />
              <SortHeader field="status" label="Status" current={state.sort} onSort={(sort) => go({ sort })} />
              <th scope="col">Nurse</th>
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
                <tr key={shift.id} className={changed.has(shift.id) ? "is-new" : undefined}>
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
                    <span className="dur">{formatLength(minutes)}</span>
                  </td>
                  <td className="strong">{shift.role}</td>
                  <td className="name">{shift.agencyName}</td>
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
                  <td className="name">{shift.claimedBy ? <PersonName id={shift.claimedBy} nameOf={nameOf} /> : <span className="muted">Nobody yet</span>}</td>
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
        noun={state.filter === ALL ? "shifts" : `${state.filter} shifts`}
        q={state.q}
        searchHint="Search finds an agency, a role or a shift id."
        filtered={state.filter !== ALL}
        dated={hasWindow(range) ? { text: windowText(range) ?? "", onShowAll: showAll } : undefined}
        empty={{ title: "No shifts yet.", text: "They appear here as agencies post them." }}
        skeleton={<SkeletonRows widths={[7, 8, 2, 7, 4, 6, 3]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        {null}
      </ListBody>
    </Section>
  );
}
