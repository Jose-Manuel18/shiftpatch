"use client";

import { useMemo } from "react";
import { fetchList, sortOptions } from "@/lib/client/fetch-list";
import { hasWindow, localToday, resolveWindow, windowQuery, windowText } from "@/lib/client/date-window";
import { toApiQuery, type ListConfig } from "@/lib/client/list-state";
import type { Shift } from "@/lib/client/types";
import { BarSpacer, CountText, ListBar, Pager, SearchField } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { DateWindowControl, WindowCount, useDateWindow } from "@/components/list/date-window";
import { Section } from "@/components/list/section";
import { SortSelect } from "@/components/list/sort-select";
import { useListData, useListUrl } from "@/components/list/use-list";
import { useClampPage } from "@/components/list/use-clamp-page";
import { usePageSync, useMarked } from "@/components/list/sync";
import { ClaimButton } from "@/components/shifts/page-actions";
import { ShiftLine, ShiftsHead } from "./shift-line";

export const OPEN_LIST: ListConfig = { prefix: "open", sorts: ["date", "role", "agencyName"], defaultSort: "date", defaultRows: 25 };

const SORTS = sortOptions([
  { field: "date", asc: "Soonest first", desc: "Latest first" },
  { field: "role", asc: "Role A to Z", desc: "Role Z to A" },
  { field: "agencyName", asc: "Agency A to Z", desc: "Agency Z to A" },
]);

/** Every open shift from every agency, soonest first (DESIGN.md "Nurse", section 1). One page of rows, asked of the server. */
export function OpenShifts() {
  const { state, href, go } = useListUrl(OPEN_LIST);
  const dates = useDateWindow("open", "shifts");
  const { tick } = usePageSync();

  const query = useMemo(() => toApiQuery(state, OPEN_LIST), [state]);
  const queryKey = JSON.stringify([query, dates.window]);
  const list = useListData<Shift>({
    queryKey,
    refreshKey: tick,
    // A preset is worked out again on each ask, so "Today" rolls over at midnight by itself.
    load: (signal) => fetchList<Shift>("/api/shifts", "shifts", { ...query, status: "open", ...windowQuery(dates.window, localToday()) }, signal),
  });
  useClampPage(list, state, go);
  const marked = useMarked(list.rows.map((shift) => shift.id));

  const range = resolveWindow(dates.window, localToday());
  const showAll = () => dates.go({ dates: "", from: "", to: "" });

  return (
    <Section id="open-shifts" title="Open shifts" hint="From every agency. One tap claims a shift.">
      <ListBar label="Open shifts" filters={Number(hasWindow(range))}>
        <SearchField name="open.q" label="Search open shifts" placeholder="Search role, agency or shift id" value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <DateWindowControl prefix="open" kind="shifts" label="open shifts" window={dates.window} go={dates.go} />
        <SortSelect label="open shifts" name="open.sort" value={state.sort} options={SORTS} onSort={(sort) => go({ sort })} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={range} />} />
        <Pager state={state} total={list.total} label="open shifts" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
      </ListBar>
      <ListBody
        data={list}
        subject="shifts"
        noun="open shifts"
        q={state.q}
        searchHint="Search looks at the role, the agency and the shift id."
        filtered={false}
        dated={hasWindow(range) ? { text: windowText(range) ?? "", onShowAll: showAll } : undefined}
        empty={{ title: "No open shifts right now.", text: "New shifts appear here as agencies post them." }}
        skeleton={<SkeletonRows widths={[7, 8, 2, 9, 4]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        <ShiftsHead sort={state.sort} onSort={(sort) => go({ sort })} />
        <ul className="shifts" aria-labelledby="open-shifts-h">
          {list.rows.map((shift) => (
            <ShiftLine key={shift.id} shift={shift} testId="shift-list-item" marked={marked.has(shift.id)}>
              <ClaimButton shift={shift} />
            </ShiftLine>
          ))}
        </ul>
      </ListBody>
    </Section>
  );
}
