"use client";

// Section 3 of the agency page: one line per filled shift up to today, latest first (DESIGN.md "Agency"; AGENTS.md
// rule 45). "Export CSV" is a plain link to the export route with the list's search, sort and date window. The file holds
// every matching line, not only this page.

import { useCallback } from "react";
import { hasWindow, localToday, resolveWindow, windowQuery, windowText } from "@/lib/client/date-window";
import { track } from "@/lib/client/analytics";
import { exportHref } from "@/lib/client/export-url";
import { fetchList, sortOptions } from "@/lib/client/fetch-list";
import { toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { formatTimesheetHours, shiftSpan } from "@/lib/client/shift-time";
import type { Timesheet } from "@/lib/client/types";
import { BarSpacer, CountText, HoursTotal, ListBar, Pager, SearchField } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { DateWindowControl, WindowCount, useDateWindow } from "@/components/list/date-window";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { SortSelect } from "@/components/list/sort-select";
import { useClampPage } from "@/components/list/use-clamp-page";
import { usePageSync, useReportUpdated } from "@/components/list/sync";
import { ExportButton } from "@/components/list/export-button";
import { useListData, useListUrl } from "@/components/list/use-list";
import { NextDay, ShiftId } from "@/components/shifts/shift-cells";
import { TableFrame } from "@/components/admin/table-frame";

const TIMESHEETS: ListConfig = {
  prefix: "times",
  defaultSort: "-date",
  sorts: ["date", "hours", "nurseName", "agencyName"],
  defaultRows: 5,
};

const SORTS = sortOptions([
  { field: "date", asc: "Earliest first", desc: "Latest first" },
  { field: "hours", asc: "Fewest hours", desc: "Most hours" },
  { field: "nurseName", asc: "Nurse A to Z", desc: "Nurse Z to A" },
]);

export function TimesheetsSection() {
  const { tick } = usePageSync();
  const url = useListUrl(TIMESHEETS);
  const { state } = url;
  const dates = useDateWindow("times", "timesheets");

  const apiQuery = { ...toApiQuery(state, TIMESHEETS), ...windowQuery(dates.window, localToday()) };
  const queryKey = JSON.stringify(apiQuery);

  const load = useCallback(
    async (signal: AbortSignal) => {
      return fetchList<Timesheet>("/api/timesheets", "timesheets", apiQuery, signal);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryKey],
  );
  const list = useListData<Timesheet>({ load, queryKey, refreshKey: tick });
  useClampPage(list, state, url.go);

  useReportUpdated(list.updatedAt);

  const range = resolveWindow(dates.window, localToday());

  return (
    <Section id="timesheets" title="Timesheets" hint="One line per filled shift, up to today. The file holds every matching line, not only this page.">
      <ListBar label="Timesheets" filters={Number(hasWindow(range))}>
        <SearchField name="times.q" label="Search timesheets" placeholder="Search nurse, role or shift id" value={state.q} onSearch={(q) => url.go({ q }, { replace: true })} />
        <DateWindowControl prefix="times" kind="timesheets" label="timesheets" window={dates.window} go={dates.go} />
        <SortSelect always label="timesheets" name="times.sort" value={state.sort} options={SORTS} onSort={(sort) => url.go({ sort })} />
        <BarSpacer />
        <CountText
          state={state}
          shown={list.rows.length}
          total={list.total}
          suffix={
            <>
              <WindowCount range={range} />
              <HoursTotal hours={list.hours} />
            </>
          }
        />
        <Pager state={state} total={list.total} href={(page) => url.href({ page })} onRows={(rows) => url.go({ rows })} label="timesheets" />
        <ExportButton href={exportHref("/api/timesheets/export", { q: state.q, sort: state.sort, ...windowQuery(dates.window, localToday()) })} total={list.total} onDownload={() => track.exportDownloaded("timesheets")} />
      </ListBar>
      <TableFrame busy={list.refreshing}>
        <table className="tt tt-fit" data-testid="timesheet-table">
          <thead>
            <tr>
              <SortHeader field="date" label="Date" current={state.sort} onSort={(sort) => url.go({ sort })} />
              <th scope="col">Time</th>
              <SortHeader field="hours" label="Hours" current={state.sort} onSort={(sort) => url.go({ sort })} numeric />
              <th scope="col">Shift</th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((row) => (
              <tr key={row.shiftId}>
                <td>
                  <span className="m strong">{row.date}</span>
                  <span className="sub">
                    {row.role} · {row.nurseName}
                  </span>
                </td>
                <td className="m">
                  {row.startTime} – {row.endTime}
                  {shiftSpan(row.startTime, row.endTime).endsNextDay && (
                    <NextDay />
                  )}
                </td>
                <td className="num">{formatTimesheetHours(row.hours)}</td>
                <td className="m">
                  <ShiftId id={row.shiftId} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
      <ListBody
        data={list}
        subject="timesheets"
        noun="timesheet lines"
        q={state.q}
        searchHint="Search finds a nurse, a role or a shift id."
        filtered={false}
        dated={hasWindow(range) ? { text: windowText(range) ?? "", onShowAll: () => dates.go({ dates: "", from: "", to: "" }) } : undefined}
        onClearSearch={() => url.go({ q: "" })}
        onRetry={list.reload}
        skeleton={<SkeletonRows widths={[8, 8, 3, 4]} />}
        empty={{ title: "No hours yet.", text: "A filled shift shows here from its date on." }}
      >
        {null}
      </ListBody>
    </Section>
  );
}
