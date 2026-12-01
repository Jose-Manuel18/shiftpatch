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
import { useSession } from "@/components/shell/session";
import { NurseCancelPair } from "@/components/shifts/page-actions";
import { ShiftLine } from "./shift-line";

export const MINE_LIST: ListConfig = { prefix: "mine", sorts: ["date", "role", "agencyName"], defaultSort: "-date", defaultRows: 5 };

const SORTS = sortOptions([
  { field: "date", asc: "Soonest first", desc: "Latest first" },
  { field: "role", asc: "Role A to Z", desc: "Role Z to A" },
  { field: "agencyName", asc: "Agency A to Z", desc: "Agency Z to A" },
]);

/**
 * The shifts this nurse holds, latest first. `shift-cancel-button` sits here, and `shift-list-item` does not: the spec says
 * "the open-shifts list", and the owner confirmed it (2026-11-26).
 */
export function MyShifts() {
  const { user } = useSession();
  const { state, href, go } = useListUrl(MINE_LIST);
  const dates = useDateWindow("mine", "shifts");
  const { tick } = usePageSync();

  const me = user?.id ?? "";
  const query = useMemo(() => toApiQuery(state, MINE_LIST), [state]);
  const queryKey = JSON.stringify([query, dates.window, me]);
  const list = useListData<Shift>({
    queryKey,
    refreshKey: tick,
    load: (signal) => fetchList<Shift>("/api/shifts", "shifts", { ...query, claimedBy: me, ...windowQuery(dates.window, localToday()) }, signal),
  });
  useClampPage(list, state, go);
  const marked = useMarked(list.rows.map((shift) => shift.id));

  const range = resolveWindow(dates.window, localToday());
  const showAll = () => dates.go({ dates: "", from: "", to: "" });

  return (
    <Section id="my-shifts" title="My shifts" hint="Cancelling opens the shift again for other nurses.">
      <ListBar label="My shifts" filters={Number(hasWindow(range))}>
        <SearchField name="mine.q" label="Search my shifts" placeholder="Search agency, role or shift id" value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <DateWindowControl prefix="mine" kind="shifts" label="my shifts" window={dates.window} go={dates.go} />
        <SortSelect always label="my shifts" name="mine.sort" value={state.sort} options={SORTS} onSort={(sort) => go({ sort })} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={range} />} />
        <Pager state={state} total={list.total} label="my shifts" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
      </ListBar>
      <ListBody
        data={list}
        subject="shifts"
        noun="shifts"
        q={state.q}
        searchHint="Search looks at the agency, the role and the shift id."
        filtered={false}
        dated={hasWindow(range) ? { text: windowText(range) ?? "", onShowAll: showAll } : undefined}
        empty={{ title: "You hold no shifts.", text: "Claim an open shift and it shows here." }}
        skeleton={<SkeletonRows widths={[7, 8, 2, 9, 4]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        <ul className="shifts stack stack-pair" aria-labelledby="my-shifts-h">
          {list.rows.map((shift) => (
            <ShiftLine key={shift.id} shift={shift} marked={marked.has(shift.id)}>
              <NurseCancelPair shift={shift} />
            </ShiftLine>
          ))}
        </ul>
      </ListBody>
    </Section>
  );
}
