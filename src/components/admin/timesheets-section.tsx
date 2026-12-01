"use client";

// Section 5 of the admin page: every timesheet, one line per filled shift up to today, latest first. The server filters by
// search and dates, sorts and pages; the CSV export carries the same search, sort and dates and holds every matching line.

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
import { usePageSync, useReportUpdated } from "@/components/list/sync";
import { useClampPage } from "@/components/list/use-clamp-page";
import { ExportButton } from "@/components/list/export-button";
import { useListData, useListUrl } from "@/components/list/use-list";
import { useNow } from "@/components/list/use-now";
import { RecordLink } from "@/components/shifts/record-link";
import { NextDay, ShiftId } from "@/components/shifts/shift-cells";
import { TableFrame } from "./table-frame";

export const TIMES_LIST: ListConfig = {
  prefix: "times",
  defaultSort: "-date",
  sorts: ["date", "hours", "nurseName", "agencyName"],
  defaultRows: 5,
};

// The nurse and the agency share the date's second line, so they have no heading to sort by: the select sorts by them.
const SORTS = sortOptions([
  { field: "date", asc: "Earliest first", desc: "Latest first" },
  { field: "hours", asc: "Fewest hours", desc: "Most hours" },
  { field: "nurseName", asc: "Nurse A to Z", desc: "Nurse Z to A" },
  { field: "agencyName", asc: "Agency A to Z", desc: "Agency Z to A" },
]);

/** Every timesheet (the admin page), or one nurse's or one agency's (a record page). Only the admin may ask for a nurse or an agency (README). */
export type TimesheetsScope = { nurseId?: string; agencyId?: string };

export function TimesheetsSection({ scope = {} }: { scope?: TimesheetsScope }) {
  const { state, href, go } = useListUrl(TIMES_LIST);
  const dates = useDateWindow("times", "timesheets");
  const { tick } = usePageSync();
  const now = useNow();

  const query = { ...toApiQuery(state, TIMES_LIST), ...scope };
  const list = useListData<Timesheet>({
    queryKey: JSON.stringify([query, dates.window]),
    refreshKey: tick,
    load: (signal) => fetchList<Timesheet>("/api/timesheets", "timesheets", { ...query, ...windowQuery(dates.window, localToday()) }, signal),
  });
  useClampPage(list, state, go);

  useReportUpdated(list.updatedAt);

  const range = resolveWindow(dates.window, localToday(now));
  const showAll = () => dates.go({ dates: "", from: "", to: "" });

  return (
    <Section id="timesheets" title="Timesheets" hint="One line per filled shift, up to today. The file holds every matching line, not only this page.">
      <ListBar label="Timesheets" filters={Number(hasWindow(range))}>
        <SearchField name="times.q" label="Search timesheets" placeholder="Search nurse, agency, role or shift id" value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <DateWindowControl prefix="times" kind="timesheets" label="timesheets" window={dates.window} go={dates.go} />
        <SortSelect
          always
          label="timesheets"
          name="times.sort"
          value={state.sort}
          options={SORTS.filter((option) => !(scope.nurseId && option.value.endsWith("nurseName")) && !(scope.agencyId && option.value.endsWith("agencyName")))}
          onSort={(sort) => go({ sort })}
        />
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
        <Pager state={state} total={list.total} label="timesheets" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
        <ExportButton href={exportHref("/api/timesheets/export", { q: state.q, sort: state.sort, ...range, ...scope })} total={list.total} onDownload={() => track.exportDownloaded("timesheets")} />
      </ListBar>
      <TableFrame busy={list.refreshing}>
        <table className="tt tt-fit" data-testid="timesheet-table">
          <thead>
            <tr>
              <SortHeader field="date" label="Date" current={state.sort} onSort={(sort) => go({ sort })} />
              <th scope="col">Time</th>
              <SortHeader field="hours" label="Hours" current={state.sort} onSort={(sort) => go({ sort })} numeric />
              <th scope="col">Shift</th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((row) => (
              <tr key={row.shiftId}>
                <td>
                  <span className="m strong">{row.date}</span>
                  <span className="sub">
                    {row.role}
                    {!scope.nurseId && (
                      <>
                        {" · "}
                        <RecordLink kind="nurse" id={row.nurseId}>
                          {row.nurseName}
                        </RecordLink>
                      </>
                    )}
                    {!scope.agencyId && (
                      <>
                        {" · "}
                        <RecordLink kind="agency" id={row.agencyId}>
                          {row.agencyName}
                        </RecordLink>
                      </>
                    )}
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
        searchHint="Search finds a nurse, an agency, a role or a shift id."
        filtered={false}
        dated={hasWindow(range) ? { text: windowText(range) ?? "", onShowAll: showAll } : undefined}
        empty={{ title: "No hours yet.", text: "A filled shift shows here from its date on." }}
        skeleton={<SkeletonRows widths={[10, 8, 3, 4]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        {null}
      </ListBody>
    </Section>
  );
}
