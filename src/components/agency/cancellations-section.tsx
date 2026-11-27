"use client";

// Section 2 of the agency page: each cancel of one of this agency's shifts, newest first (DESIGN.md "Agency"). The reason
// filter's numbers come from `X-Total-Count` on a `limit=1` request per value, never counted in the browser.

import { useCallback, useEffect } from "react";
import { api } from "@/lib/client/api";
import { fetchList, sortOptions } from "@/lib/client/fetch-list";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import type { Cancellation } from "@/lib/client/types";
import { BarSpacer, CountText, ListBar, Pager, SearchField, StatusFilter } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { SortSelect } from "@/components/list/sort-select";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { PersonName, useNames } from "@/components/shell/names";
import { ShiftId } from "@/components/shifts/shift-cells";
import { Tag } from "@/components/ui/tag";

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

const REASONS = [ALL, "no-show", "advance"] as const;

const pad = (value: number) => String(value).padStart(2, "0");

/** The moment a cancel happened, on the viewer's own clock: `2026-11-26 14:07:12`. */
function stamp(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;
}

type Props = { tick: number; onLoaded: (at: number) => void };

export function CancellationsSection({ tick, onLoaded }: Props) {
  const url = useListUrl(CANCELLATIONS);
  const { state } = url;
  const apiQuery = toApiQuery(state, CANCELLATIONS);
  const queryKey = JSON.stringify([apiQuery, tick]);

  const load = useCallback(
    async (signal: AbortSignal) => {
      return fetchList<Cancellation>("/api/cancellations", "cancellations", apiQuery, signal);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryKey],
  );
  const list = useListData<Cancellation>({ load, queryKey });
  useClampPage(list, state, url.go);

  // One tiny request per reason, for the numbers in the filter. The server counts.
  const loadCounts = useCallback(async (signal: AbortSignal) => {
    const totals = await Promise.all(
      REASONS.map(async (reason) => {
        const { total } = await api.get("/api/cancellations", { limit: 1, reason: reason === ALL ? undefined : reason }, { signal });
        return total ?? 0;
      }),
    );
    return { rows: [totals], total: 1 };
  }, []);
  const counts = useListData<number[]>({ load: loadCounts, queryKey: `reasons|${tick}` });
  const totals = counts.rows[0];

  const { updatedAt } = list;
  useEffect(() => {
    if (updatedAt !== undefined) onLoaded(updatedAt);
  }, [updatedAt, onLoaded]);

  const nameOf = useNames(list.rows.flatMap((row) => [row.previousNurseId, row.cancelledBy]));

  return (
    <Section id="cancellations" title="Cancellations" hint="Each time one of your filled shifts was cancelled, and why. Times are on this device's clock.">
      <ListBar label="Cancellations">
        <StatusFilter
          label="Filter cancellations by reason"
          current={state.filter}
          href={(filter) => url.href({ filter })}
          items={REASONS.map((reason, index) => ({ value: reason, label: reason === ALL ? "all" : reason, count: totals?.[index] }))}
        />
        <SearchField name="cancellations.q" label="Search cancellations" placeholder="Search nurse or shift id" value={state.q} onSearch={(q) => url.go({ q }, { replace: true })} />
        <SortSelect label="cancellations" name="cancellations.sort" value={state.sort} options={SORTS} onSort={(sort) => url.go({ sort })} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} />
        <Pager state={state} total={list.total} href={(page) => url.href({ page })} onRows={(rows) => url.go({ rows })} label="cancellations" />
      </ListBar>
      <ListBody
        data={list}
        subject="cancellations"
        noun={state.filter === ALL ? "cancellations" : `${state.filter} cancellations`}
        q={state.q}
        searchHint="Search finds a nurse's name or a shift id."
        filtered={state.filter !== ALL}
        onClearSearch={() => url.go({ q: "" })}
        onRetry={list.reload}
        skeleton={<SkeletonRows widths={[9, 4, 4, 7, 6]} />}
        empty={{ title: "No cancellations yet.", text: "When a nurse cancels or does not show, the shift opens again and the cancellation is listed here." }}
      >
        <div className="scroll-x">
          <table className="tt">
            <thead>
              <tr>
                <SortHeader field="createdAt" label="Cancelled at" current={state.sort} onSort={(sort) => url.go({ sort })} />
                <SortHeader field="shiftId" label="Shift" current={state.sort} onSort={(sort) => url.go({ sort })} />
                <SortHeader field="reason" label="Reason" current={state.sort} onSort={(sort) => url.go({ sort })} />
                <th scope="col">Nurse who held it</th>
                <th scope="col">Cancelled by</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((row) => (
                <tr key={row.id}>
                  <td className="m">
                    <time dateTime={row.createdAt}>{stamp(row.createdAt)}</time>
                  </td>
                  <td className="m">
                    <ShiftId id={row.shiftId} />
                  </td>
                  <td>
                    <Tag>{row.reason}</Tag>
                  </td>
                  <td>
                    <PersonName id={row.previousNurseId} nameOf={nameOf} />
                  </td>
                  <td>
                    <PersonName id={row.cancelledBy} nameOf={nameOf} />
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
