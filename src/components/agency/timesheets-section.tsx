"use client";

// Section 3 of the agency page: one line per filled shift up to today, latest first (DESIGN.md "Agency"; AGENTS.md
// rule 45). "Export CSV" is a plain link to the export route with the list's search, sort and date window. The file holds
// every matching line, not only this page.

import { useCallback, useEffect } from "react";
import { api } from "@/lib/client/api";
import { ALL_DATES, describeWindow, TIMESHEET_PRESETS } from "@/lib/client/date-window";
import { exportHref } from "@/lib/client/export-url";
import { toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { shiftSpan } from "@/lib/client/shift-time";
import type { Timesheet } from "@/lib/client/types";
import { BarSpacer, CountText, ListBar, Pager, SearchField } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { DateWindowControl } from "@/components/list/date-window-control";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { useDateWindow } from "@/components/list/use-date-window";
import { useListData, useListUrl } from "@/components/list/use-list";
import { ShiftId } from "@/components/shifts/shift-cells";
import { DownloadIcon } from "@/components/ui/icons";

const TIMESHEETS: ListConfig = {
  prefix: "times",
  defaultSort: "-date",
  sorts: ["date", "hours", "nurseName", "agencyName"],
  defaultRows: 10,
};

type Props = { tick: number; onLoaded: (at: number) => void };

export function TimesheetsSection({ tick, onLoaded }: Props) {
  const url = useListUrl(TIMESHEETS);
  const { state } = url;
  const window = useDateWindow("times", TIMESHEET_PRESETS);

  const apiQuery = { ...toApiQuery(state, TIMESHEETS), ...window.resolved };
  const queryKey = `${JSON.stringify(apiQuery)}|${tick}`;

  const load = useCallback(
    async (signal: AbortSignal) => {
      const { data, total } = await api.get<{ timesheets: Timesheet[] }>("/api/timesheets", apiQuery, { signal });
      return { rows: data.timesheets, total: total ?? data.timesheets.length };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryKey],
  );
  const list = useListData<Timesheet>({ load, queryKey });

  const { updatedAt } = list;
  useEffect(() => {
    if (updatedAt !== undefined) onLoaded(updatedAt);
  }, [updatedAt, onLoaded]);

  const windowText = describeWindow(window.resolved);

  return (
    <Section id="timesheets" title="Timesheets" hint="One line per filled shift, up to today. The file holds every matching line, not only this page.">
      <ListBar label="Timesheets">
        <SearchField name="times.q" label="Search timesheets" placeholder="Search nurse, role or shift id" value={state.q} onSearch={(q) => url.go({ q }, { replace: true })} />
        <DateWindowControl
          subject="Dates for timesheets"
          presets={TIMESHEET_PRESETS}
          window={window}
          after={
            <label className="only-phone">
              <span className="sr-only">Sort timesheets</span>
              <select className="select" name="times.sort" value={state.sort} onChange={(event) => url.go({ sort: event.target.value })}>
                <option value="-date">Latest first</option>
                <option value="date">Earliest first</option>
                <option value="-hours">Most hours</option>
                <option value="nurseName">Nurse</option>
              </select>
            </label>
          }
        />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} window={windowText} />
        <Pager state={state} total={list.total} href={(page) => url.href({ page })} onRows={(rows) => url.go({ rows })} label="timesheets" />
        <a className="btn" href={exportHref("/api/timesheets/export", { q: state.q, sort: state.sort, ...window.resolved })} download>
          <DownloadIcon />
          Export CSV
        </a>
      </ListBar>
      <ListBody
        data={list}
        subject="timesheets"
        noun="timesheet lines"
        q={state.q}
        searchHint="Search finds a nurse, a role or a shift id."
        filtered={false}
        windowText={windowText}
        onShowAllDates={() => window.go(ALL_DATES)}
        onClearSearch={() => url.go({ q: "" })}
        onRetry={list.reload}
        skeleton={<SkeletonRows widths={[6, 8, 3, 3, 7, 4]} />}
        empty={{ title: "No hours yet.", text: "A filled shift shows here from its date on." }}
      >
        <div className="scroll-x">
          <table className="tt" data-testid="timesheet-table">
            <thead>
              <tr>
                <SortHeader field="date" label="Date" current={state.sort} onSort={(sort) => url.go({ sort })} />
                <th scope="col">Time</th>
                <SortHeader field="hours" label="Hours" current={state.sort} onSort={(sort) => url.go({ sort })} numeric />
                <th scope="col">Role</th>
                <SortHeader field="nurseName" label="Nurse" current={state.sort} onSort={(sort) => url.go({ sort })} />
                <th scope="col">Shift</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((row) => (
                <tr key={row.shiftId}>
                  <td className="m strong">{row.date}</td>
                  <td className="m">
                    {row.startTime} – {row.endTime}
                    {shiftSpan(row.startTime, row.endTime).endsNextDay && (
                      <span className="plus" title="Ends the next day">
                        +1
                      </span>
                    )}
                  </td>
                  <td className="num">{row.hours.toFixed(2)}</td>
                  <td className="strong">{row.role}</td>
                  <td>{row.nurseName}</td>
                  <td className="m">
                    <ShiftId id={row.shiftId} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ListBody>
    </Section>
  );
}
