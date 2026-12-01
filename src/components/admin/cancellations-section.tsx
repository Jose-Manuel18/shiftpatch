"use client";

// Section 3 of the admin page: every cancellation, newest first, with who held the shift and who cancelled it. Names come
// from the directory, one request per page (DESIGN.md "Names").

import { formatStamp } from "@/lib/client/shift-time";
import { fetchList } from "@/lib/client/fetch-list";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import type { Cancellation } from "@/lib/client/types";
import { BarSpacer, CountText, ListBar, Pager, SearchField, StatusFilter } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { DateWindowControl, WindowCount, useRecordsWindow } from "@/components/list/date-window";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { usePageSync, useReportUpdated } from "@/components/list/sync";
import { PersonName, usePeople } from "@/components/shell/names";
import { ShiftId } from "@/components/shifts/shift-cells";
import { Tag } from "@/components/ui/tag";
import { TableFrame } from "./table-frame";

const REASONS = ["no-show", "advance"] as const;

export const CANCELLATIONS_LIST: ListConfig = {
  prefix: "cancellations",
  filterParam: "reason",
  filters: REASONS,
  defaultSort: "-createdAt",
  sorts: ["createdAt", "shiftId", "reason"],
  defaultRows: 5,
};

/** Every cancellation (the admin page), or one nurse's or one agency's (F20, their record pages). */
export type CancellationsScope = { nurseId?: string; agencyId?: string };

export function CancellationsSection({ scope = {} }: { scope?: CancellationsScope } = {}) {
  const { state, href, go } = useListUrl(CANCELLATIONS_LIST);
  const { tick } = usePageSync();
  const dates = useRecordsWindow("cancellations");

  const query = { ...toApiQuery(state, CANCELLATIONS_LIST), ...scope, ...dates.query, includeCounts: 1 };
  const list = useListData<Cancellation>({
    queryKey: JSON.stringify(query),
    refreshKey: tick,
    load: (signal) => fetchList<Cancellation>("/api/cancellations", "cancellations", query, signal),
  });
  useClampPage(list, state, go);
  // F20: the numbers beside the filter come in the same answer as the rows (`includeCounts=1`).
  const counts = list.counts;

  useReportUpdated(list.updatedAt);

  const people = usePeople(list.rows.flatMap((row) => [row.previousNurseId, row.cancelledBy]));

  return (
    <Section
      id="cancellations"
      title="Cancellations"
      hint={
        scope.nurseId
          ? "Each time a shift this nurse held was cancelled, and why. Times are on this device's clock."
          : scope.agencyId
            ? "Each time one of this agency's filled shifts was cancelled, and why. Times are on this device's clock."
            : "Each time a filled shift was cancelled, and why. Times are on this device's clock."
      }
    >
      <ListBar label="Cancellations" filters={Number(state.filter !== ALL) + Number(dates.on)}>
        <StatusFilter
          label="Filter cancellations by reason"
          current={state.filter}
          href={(filter) => href({ filter })}
          items={[{ value: ALL, label: "all", count: counts?.[ALL] }, ...REASONS.map((reason) => ({ value: reason, label: reason, count: counts?.[reason] }))]}
        />
        <SearchField name="cancellations.q" label="Search cancellations" placeholder="Search nurse or shift id" value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <DateWindowControl prefix="cancellations" kind="records" label="cancellations" window={dates.window} go={dates.go} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={dates.range} />} />
        <Pager state={state} total={list.total} label="cancellations" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
      </ListBar>
      <TableFrame busy={list.refreshing}>
        <table className="tt tt-fit">
          <thead>
            <tr>
              <SortHeader field="createdAt" label="Cancelled at" current={state.sort} onSort={(sort) => go({ sort })} />
              <SortHeader field="shiftId" label="Shift" current={state.sort} onSort={(sort) => go({ sort })} />
              <SortHeader field="reason" label="Reason" current={state.sort} onSort={(sort) => go({ sort })} />
              <th scope="col">Nurse who held it</th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <time className="m" dateTime={row.createdAt}>
                    {formatStamp(row.createdAt)}
                  </time>
                  <span className="sub">
                    by <PersonName id={row.cancelledBy} people={people} />
                  </span>
                </td>
                <td className="m">
                  <ShiftId id={row.shiftId} />
                </td>
                <td>
                  <Tag>{row.reason}</Tag>
                </td>
                <td>
                  <PersonName id={row.previousNurseId} people={people} kind="nurse" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
      <ListBody
        data={list}
        subject="cancellations"
        noun={state.filter === ALL ? "cancellations" : `${state.filter} cancellations`}
        q={state.q}
        searchHint="Search finds a nurse's name or a shift id."
        filtered={state.filter !== ALL}
        dated={dates.dated}
        empty={{ title: "No cancellations yet.", text: "When a filled shift is cancelled, the shift opens again and the cancellation is listed here." }}
        skeleton={<SkeletonRows widths={[9, 4, 4, 7]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        {null}
      </ListBody>
    </Section>
  );
}
