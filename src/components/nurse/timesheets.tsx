"use client";

import { useMemo } from "react";
import { track } from "@/lib/client/analytics";
import { buildUrl } from "@/lib/client/api";
import { fetchList, sortOptions } from "@/lib/client/fetch-list";
import { hasWindow, localToday, resolveWindow, windowQuery, windowText } from "@/lib/client/date-window";
import { toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { formatTimesheetHours, shiftSpan } from "@/lib/client/shift-time";
import type { Timesheet } from "@/lib/client/types";
import { BarSpacer, CountText, HoursTotal, ListBar, Pager, SearchField } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { DateWindowControl, WindowCount, useDateWindow } from "@/components/list/date-window";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { SortSelect } from "@/components/list/sort-select";
import { ExportButton } from "@/components/list/export-button";
import { useListData, useListUrl } from "@/components/list/use-list";
import { useClampPage } from "@/components/list/use-clamp-page";
import { usePageSync } from "@/components/list/sync";
import { NextDay, ShiftId } from "@/components/shifts/shift-cells";
import { TableFrame } from "@/components/admin/table-frame";

export const TIMES_LIST: ListConfig = { prefix: "times", sorts: ["date", "hours"], defaultSort: "-date", defaultRows: 5 };

const SORTS = sortOptions([
  { field: "date", asc: "Oldest first", desc: "Latest first" },
  { field: "hours", asc: "Fewest hours", desc: "Most hours" },
]);

/**
 * One line per shift this nurse filled, dated today or earlier (AGENTS.md rule 45), latest first. The table, with its test
 * ID, is on the page from the first paint: the skeleton and the empty line sit under its heading row.
 */
export function Timesheets() {
  const { state, href, go } = useListUrl(TIMES_LIST);
  const dates = useDateWindow("times", "timesheets");
  const { tick } = usePageSync();

  const query = useMemo(() => toApiQuery(state, TIMES_LIST), [state]);
  const queryKey = JSON.stringify([query, dates.window]);
  const list = useListData<Timesheet>({
    queryKey,
    refreshKey: tick,
    load: (signal) => fetchList<Timesheet>("/api/timesheets", "timesheets", { ...query, ...windowQuery(dates.window, localToday()) }, signal),
  });
  useClampPage(list, state, go);

  const range = resolveWindow(dates.window, localToday());
  const showAll = () => dates.go({ dates: "", from: "", to: "" });
  // The file holds every matching line, so the link carries the search, the sort and the window, and no paging.
  const exportHref = buildUrl("/api/timesheets/export", { ...(state.q ? { q: state.q } : {}), ...(state.sort ? { sort: state.sort } : {}), ...windowQuery(dates.window, localToday()) });

  return (
    <Section id="timesheets" title="Timesheets" hint="One line per shift you filled, up to today.">
      <ListBar label="Timesheets" filters={Number(hasWindow(range))}>
        <SearchField name="times.q" label="Search timesheets" placeholder="Search role, agency or shift id" value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <DateWindowControl prefix="times" kind="timesheets" label="timesheets" window={dates.window} go={dates.go} />
        <SortSelect label="timesheets" name="times.sort" value={state.sort} options={SORTS} onSort={(sort) => go({ sort })} />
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
        <ExportButton href={exportHref} total={list.total} onDownload={() => track.exportDownloaded("timesheets")} />
      </ListBar>
      <TableFrame busy={list.refreshing}>
        <table className="tt tt-fit" data-testid="timesheet-table">
          <thead>
            <tr>
              <SortHeader field="date" label="Date" current={state.sort} onSort={(sort) => go({ sort })} />
              <th scope="col">Time</th>
              <SortHeader field="hours" label="Hours" current={state.sort} onSort={(sort) => go({ sort })} numeric />
              <th scope="col" className="hide-phone">
                Shift
              </th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((row) => (
              <tr key={row.shiftId}>
                <td>
                  <span className="m strong">{row.date}</span>
                  <span className="sub">
                    {row.role} · {row.agencyName}
                  </span>
                </td>
                <td className="m">
                  {row.startTime} – {row.endTime}
                  {shiftSpan(row.startTime, row.endTime).endsNextDay && (
                    <NextDay />
                  )}
                </td>
                <td className="num">{formatTimesheetHours(row.hours)}</td>
                <td className="m hide-phone">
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
        searchHint="Search looks at the role, the agency and the shift id."
        filtered={false}
        dated={hasWindow(range) ? { text: windowText(range) ?? "", onShowAll: showAll } : undefined}
        empty={{ title: "No hours yet.", text: "A shift you filled shows here from its date on." }}
        skeleton={<SkeletonRows widths={[6, 8, 3, 4]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        {null}
      </ListBody>
    </Section>
  );
}
