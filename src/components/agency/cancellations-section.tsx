"use client";

// Section 2 of the agency page: each cancel of one of this agency's shifts, newest first (DESIGN.md "Agency"). The reason
// filter's numbers come from `X-Total-Count` on a `limit=1` request per value, never counted in the browser.

import { useCallback } from "react";
import { api } from "@/lib/client/api";
import { fetchList, sortOptions } from "@/lib/client/fetch-list";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { formatStamp } from "@/lib/client/shift-time";
import type { Cancellation } from "@/lib/client/types";
import { BarSpacer, CountText, ListBar, Pager, SearchField, StatusFilter } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { SortSelect } from "@/components/list/sort-select";
import { DateWindowControl, WindowCount, useRecordsWindow } from "@/components/list/date-window";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { usePageSync, useReportUpdated } from "@/components/list/sync";
import { PersonName, usePeople } from "@/components/shell/names";
import { ShiftId } from "@/components/shifts/shift-cells";
import { Tag } from "@/components/ui/tag";
import { ScrollX } from "@/components/list/scroll-x";

const CANCELLATIONS: ListConfig = {
  prefix: "cancellations",
  filterParam: "reason",
  filters: ["no-show", "advance"],
  defaultSort: "-createdAt",
  sorts: ["createdAt", "shiftId", "reason"],
  defaultRows: 10,
};

const SORTS = sortOptions([
  { field: "createdAt", asc: "Oldest first", desc: "Newest first" },
  { field: "shiftId", asc: "Shift, oldest first", desc: "Shift, newest first" },
  { field: "reason", asc: "Reason A to Z", desc: "Reason Z to A" },
]);

const REASON_VALUES = ["no-show", "advance"] as const;
const REASONS = [ALL, ...REASON_VALUES] as const;

export function CancellationsSection() {
  const { tick } = usePageSync();
  const url = useListUrl(CANCELLATIONS);
  const { state } = url;
  const dates = useRecordsWindow("cancellations");
  const apiQuery = { ...toApiQuery(state, CANCELLATIONS), ...dates.query };
  const queryKey = JSON.stringify(apiQuery);

  const load = useCallback(
    async (signal: AbortSignal) => {
      return fetchList<Cancellation>("/api/cancellations", "cancellations", apiQuery, signal);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryKey],
  );
  const list = useListData<Cancellation>({ load, queryKey, refreshKey: tick });
  useClampPage(list, state, url.go);

  // One tiny request per reason (matching the search `q`), summed for "all" so counts never disagree with the list.
  const searchTerm = state.q.trim();
  const windowKey = JSON.stringify(dates.query);
  const loadCounts = useCallback(
    async (signal: AbortSignal) => {
      const perReason = await Promise.all(
        REASON_VALUES.map(async (reason) => {
          const { total } = await api.get("/api/cancellations", { limit: 1, reason, q: searchTerm, ...JSON.parse(windowKey) }, { signal });
          return total ?? 0;
        }),
      );
      const all = perReason.reduce((sum, n) => sum + n, 0);
      return { rows: [[all, ...perReason]], total: 1 };
    },
    [searchTerm, windowKey],
  );
  const counts = useListData<number[]>({ load: loadCounts, queryKey: `reasons|${searchTerm}|${windowKey}`, refreshKey: tick });
  const totals = counts.rows[0];

  useReportUpdated(list.updatedAt);

  const people = usePeople(list.rows.flatMap((row) => [row.previousNurseId, row.cancelledBy]));

  return (
    <Section id="cancellations" title="Cancellations" hint="Each time one of your filled shifts was cancelled, and why. Times are on this device's clock.">
      <ListBar label="Cancellations" filters={Number(state.filter !== ALL) + Number(dates.on)}>
        <StatusFilter
          label="Filter cancellations by reason"
          current={state.filter}
          href={(filter) => url.href({ filter })}
          items={REASONS.map((reason, index) => ({ value: reason, label: reason === ALL ? "all" : reason, count: totals?.[index] }))}
        />
        <SearchField name="cancellations.q" label="Search cancellations" placeholder="Search nurse or shift id" value={state.q} onSearch={(q) => url.go({ q }, { replace: true })} />
        <DateWindowControl prefix="cancellations" kind="records" label="cancellations" window={dates.window} go={dates.go} />
        <SortSelect label="cancellations" name="cancellations.sort" value={state.sort} options={SORTS} onSort={(sort) => url.go({ sort })} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={dates.range} />} />
        <Pager state={state} total={list.total} href={(page) => url.href({ page })} onRows={(rows) => url.go({ rows })} label="cancellations" />
      </ListBar>
      <ListBody
        data={list}
        subject="cancellations"
        noun={state.filter === ALL ? "cancellations" : `${state.filter} cancellations`}
        q={state.q}
        searchHint="Search finds a nurse's name or a shift id."
        filtered={state.filter !== ALL}
        dated={dates.dated}
        onClearSearch={() => url.go({ q: "" })}
        onRetry={list.reload}
        skeleton={<SkeletonRows widths={[9, 4, 4, 7]} />}
        empty={{ title: "No cancellations yet.", text: "When a nurse cancels or does not show, the shift opens again and the cancellation is listed here." }}
      >
        <ScrollX>
          <table className="tt tt-fit">
            <thead>
              <tr>
                <SortHeader field="createdAt" label="Cancelled at" current={state.sort} onSort={(sort) => url.go({ sort })} />
                <SortHeader field="shiftId" label="Shift" current={state.sort} onSort={(sort) => url.go({ sort })} />
                <SortHeader field="reason" label="Reason" current={state.sort} onSort={(sort) => url.go({ sort })} />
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
        </ScrollX>
      </ListBody>
    </Section>
  );
}
