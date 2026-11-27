"use client";

// Section 3 of the admin page: every cancellation, newest first, with who held the shift and who cancelled it. Names come
// from the directory, one request per page (DESIGN.md "Names").

import { useEffect } from "react";
import { formatStamp } from "@/lib/client/admin";
import { fetchList } from "@/lib/client/fetch-list";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import type { Cancellation } from "@/lib/client/types";
import { BarSpacer, CountText, ListBar, Pager, SearchField, StatusFilter } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { PersonName, useNames } from "@/components/shell/names";
import { ShiftId } from "@/components/shifts/shift-cells";
import { Tag } from "@/components/ui/tag";
import { TableFrame } from "./table-frame";
import { useAdminSync } from "./sync";
import { useFilterCounts } from "./use-filter-counts";

const REASONS = ["no-show", "advance"] as const;

export const CANCELLATIONS_LIST: ListConfig = {
  prefix: "cancellations",
  filterParam: "reason",
  filters: REASONS,
  defaultSort: "-createdAt",
  sorts: ["createdAt", "shiftId", "reason"],
  defaultRows: 10,
};

export function CancellationsSection() {
  const { state, href, go } = useListUrl(CANCELLATIONS_LIST);
  const { tick, loaded } = useAdminSync();

  const query = toApiQuery(state, CANCELLATIONS_LIST);
  const list = useListData<Cancellation>({
    queryKey: JSON.stringify([query, tick]),
    load: (signal) => fetchList<Cancellation>("/api/cancellations", "cancellations", query, signal),
  });
  useClampPage(list, state, go);
  const counts = useFilterCounts({ path: "/api/cancellations", param: "reason", values: REASONS, q: state.q, tick });

  const { updatedAt } = list;
  useEffect(() => {
    if (updatedAt !== undefined) loaded(updatedAt);
  }, [updatedAt, loaded]);

  const nameOf = useNames(list.rows.flatMap((row) => [row.previousNurseId, row.cancelledBy]));

  return (
    <Section id="cancellations" title="Cancellations" hint="Each time a filled shift was cancelled, and why. Times are on this device's clock.">
      <ListBar label="Cancellations">
        <StatusFilter
          label="Filter cancellations by reason"
          current={state.filter}
          href={(filter) => href({ filter })}
          items={[{ value: ALL, label: "all", count: counts?.[ALL] }, ...REASONS.map((reason) => ({ value: reason, label: reason, count: counts?.[reason] }))]}
        />
        <SearchField name="cancellations.q" label="Search cancellations" placeholder="Search nurse or shift id" value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} />
        <Pager state={state} total={list.total} label="cancellations" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
      </ListBar>
      <TableFrame busy={list.refreshing}>
        <table className="tt">
          <thead>
            <tr>
              <SortHeader field="createdAt" label="Cancelled at" current={state.sort} onSort={(sort) => go({ sort })} />
              <SortHeader field="shiftId" label="Shift" current={state.sort} onSort={(sort) => go({ sort })} />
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
      </TableFrame>
      <ListBody
        data={list}
        subject="cancellations"
        noun={state.filter === ALL ? "cancellations" : `${state.filter} cancellations`}
        q={state.q}
        searchHint="Search finds a nurse's name or a shift id."
        filtered={state.filter !== ALL}
        empty={{ title: "No cancellations yet.", text: "When a filled shift is cancelled, the shift opens again and the cancellation is listed here." }}
        skeleton={<SkeletonRows widths={[9, 4, 4, 7, 6]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        {null}
      </ListBody>
    </Section>
  );
}
