"use client";

// Section 1 of the agency page: this agency's shifts, newest post first, with the post form, the counts per status, the
// cancel pair on filled rows, and the names of the nurses who hold or held them (DESIGN.md "Agency"). Everything the
// person sees comes from the server one page at a time: the list, its counts and the directory.

import { useCallback, useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import { hasWindow, localToday, resolveWindow, windowQuery, windowText } from "@/lib/client/date-window";
import { fetchList, sortOptions } from "@/lib/client/fetch-list";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import type { BulkOutcome } from "@/lib/client/bulk-cancel";
import { emptyPostShift, type PostShiftValues } from "@/lib/client/post-shift";
import type { Shift, ShiftCounts } from "@/lib/client/types";
import { BarSpacer, CountText, ListBar, Pager, SearchField, StatusFilter } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { DateWindowControl, WindowCount, useDateWindow } from "@/components/list/date-window";
import { SortHeader } from "@/components/list/sort-header";
import { SortSelect } from "@/components/list/sort-select";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { useNow } from "@/components/list/use-now";
import { Section } from "@/components/list/section";
import { usePageSync, useMarked, useReportUpdated } from "@/components/list/sync";
import { PersonName, usePeople } from "@/components/shell/names";
import { CancelPair } from "@/components/shifts/cancel-pair";
import { BulkBar, SelectAllBox, SelectBox, rowClass, useSelection } from "@/components/shifts/selection";
import { ShiftId, ShiftWhen } from "@/components/shifts/shift-cells";
import { Button } from "@/components/ui/button";
import { PlusIcon } from "@/components/ui/icons";
import { Tag } from "@/components/ui/tag";
import { PostShiftForm } from "./post-shift-form";

const SHIFTS: ListConfig = {
  prefix: "shifts",
  filters: ["open", "filled"],
  defaultSort: "-id",
  sorts: ["id", "date", "role", "status"],
  defaultRows: 25,
};

const SORTS = sortOptions([
  { field: "id", asc: "Oldest post first", desc: "Newest post first" },
  { field: "date", asc: "Soonest first", desc: "Latest first" },
  { field: "status", asc: "Status A to Z", desc: "Status Z to A" },
]);

/** A shift and whether a cancel reopened it (one `GET /api/cancellations?shiftId=` call for the open rows on the page). */
type ShiftRow = Shift & { reopened: boolean };

export function ShiftsSection({ agencyId }: { agencyId: string }) {
  const { tick, refreshAll, mark } = usePageSync();
  const url = useListUrl(SHIFTS);
  const { state } = url;
  const dates = useDateWindow("shifts", "shifts");
  const now = useNow();
  const [formOpen, setFormOpen] = useState(false);
  const [remembered, setRemembered] = useState<PostShiftValues>(emptyPostShift);

  const apiQuery = { ...toApiQuery(state, SHIFTS), ...windowQuery(dates.window, localToday()) };
  const queryKey = JSON.stringify([apiQuery, tick]);
  // The selection is this page of this query. While rows are ticked the list does not refresh under them.
  const selection = useSelection(JSON.stringify(apiQuery));

  const load = useCallback(
    async (signal: AbortSignal) => {
      const { rows: found, total } = await fetchList<Shift>(`/api/agencies/${agencyId}/shifts`, "shifts", apiQuery, signal);
      // An open shift that a cancel reopened shows `cancelled` too. One call for the whole page. If it fails, the list still shows.
      // (A shift cancelled many times could push another off this call's 100 rows. The counts above are exact.)
      const openIds = found.filter((shift) => shift.status === "open").map((shift) => shift.id);
      let reopened = new Set<string>();
      if (openIds.length > 0) {
        try {
          const found = await api.get<{ cancellations: { shiftId: string }[] }>("/api/cancellations", { shiftId: openIds.join(","), limit: 100 }, { signal });
          reopened = new Set(found.data.cancellations.map((cancellation) => cancellation.shiftId));
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") throw error;
          if (error instanceof ApiError && error.status === 401) throw error;
        }
      }
      const rows: ShiftRow[] = found.map((shift) => ({ ...shift, reopened: reopened.has(shift.id) }));
      return { rows, total };
    },
    // `apiQuery` is rebuilt every render; `queryKey` says when it really changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agencyId, queryKey],
  );
  const list = useListData<ShiftRow>({ load, queryKey, paused: selection.selected.size > 0 });
  useClampPage(list, state, url.go);

  const windowQueryKey = JSON.stringify([dates.window, tick]);
  const loadCounts = useCallback(
    async (signal: AbortSignal) => {
      const { data } = await api.get<{ counts: ShiftCounts; total: number }>(`/api/agencies/${agencyId}/shifts/counts`, windowQuery(dates.window, localToday()), { signal });
      return { rows: [data], total: 1 };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agencyId, windowQueryKey],
  );
  const counts = useListData<{ counts: ShiftCounts; total: number }>({ load: loadCounts, queryKey: windowQueryKey });
  const summary = counts.rows[0];

  useReportUpdated(list.updatedAt);

  const people = usePeople(list.rows.map((row) => row.claimedBy));
  const marked = useMarked(list.rows.map((row) => row.id));
  const filledIds = list.rows.filter((row) => row.status === "filled").map((row) => row.id);
  const picked = list.rows.filter((row) => row.status === "filled" && selection.selected.has(row.id));
  const range = resolveWindow(dates.window, localToday());
  const empty = list.rows.length === 0;

  function openForm() {
    setFormOpen(true);
  }
  function closeForm() {
    setFormOpen(false);
    globalThis.document.getElementById("post-shift-button")?.focus();
  }

  function posted(shift: Shift, values: PostShiftValues) {
    setRemembered({ ...values, date: "" });
    setFormOpen(false);
    mark(shift.id);
    // The new shift is the newest post, so the first row of the default order: go to page 1.
    if (state.page !== 1) url.go({ page: 1 }, { replace: true });
    refreshAll();
    globalThis.document.getElementById("post-shift-button")?.focus();
  }

  function cancelled(shiftId: string, ok: boolean) {
    if (ok) mark(shiftId);
    refreshAll();
  }

  function bulkDone(outcome: BulkOutcome) {
    mark(...outcome.results.filter((result) => result.ok).map((result) => result.id));
    selection.clear();
    refreshAll();
  }

  const postButton = (
    <Button variant="primary" id="post-shift-button" aria-expanded={formOpen} aria-controls="post-shift" onClick={openForm} data-testid="agency-post-shift-button">
      <PlusIcon />
      Post a shift
    </Button>
  );

  return (
    <Section id="shifts" title="Shifts" hint="Every shift this agency posted. Any nurse on the roster can claim an open one.">
      {picked.length > 0 ? (
        <BulkBar shifts={picked} now={now} onDone={bulkDone} onClear={selection.clear}>
          {postButton}
        </BulkBar>
      ) : (
      <ListBar label="Shifts" filters={Number(state.filter !== ALL) + Number(hasWindow(range))}>
        <StatusFilter
          label="Filter shifts by status"
          current={state.filter}
          href={(filter) => url.href({ filter })}
          items={[
            { value: ALL, label: "all", count: summary?.total },
            { value: "open", label: "open", count: summary?.counts.open },
            { value: "filled", label: "filled", count: summary?.counts.filled },
          ]}
        />
        {summary && summary.counts.cancelled > 0 && (
          <a className="reopened bar-more" href="#cancellations">
            {summary.counts.cancelled} reopened by a cancel
          </a>
        )}
        <SearchField name="shifts.q" label="Search shifts" placeholder="Search role or shift id" value={state.q} onSearch={(q) => url.go({ q }, { replace: true })} />
        <DateWindowControl prefix="shifts" kind="shifts" label="shifts" window={dates.window} go={dates.go} />
        <SortSelect label="shifts" name="shifts.sort" value={state.sort} options={SORTS} onSort={(sort) => url.go({ sort })} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={range} />} />
        <Pager state={state} total={list.total} href={(page) => url.href({ page })} onRows={(rows) => url.go({ rows })} label="shifts" />
        {postButton}
      </ListBar>

      )}

      {formOpen && <PostShiftForm initial={remembered} onClose={closeForm} onPosted={posted} />}

      {!empty && (
        <div className="shifts-head cols-agency-shifts">
          <span className="pick">
            <SelectAllBox pageIds={filledIds} selection={selection} label="Select every filled shift on this page" />
          </span>
          <SortHeader as="span" field="date" label="Date" current={state.sort} onSort={(sort) => url.go({ sort })} />
          <span>Time</span>
          <SortHeader as="span" field="role" label="Role" current={state.sort} onSort={(sort) => url.go({ sort })} />
          <SortHeader as="span" field="status" label="Status" current={state.sort} onSort={(sort) => url.go({ sort })} />
          <span>Nurse</span>
          <SortHeader as="span" field="id" label="Shift" current={state.sort} onSort={(sort) => url.go({ sort })} />
          <span />
        </div>
      )}
      <ListBody
        data={list}
        subject="shifts"
        noun={state.filter === ALL ? "shifts" : `${state.filter} shifts`}
        q={state.q}
        searchHint="Search finds a role or a shift id."
        filtered={state.filter !== ALL}
        dated={hasWindow(range) ? { text: windowText(range) ?? "", onShowAll: () => dates.go({ dates: "", from: "", to: "" }) } : undefined}
        onClearSearch={() => url.go({ q: "" })}
        onRetry={list.reload}
        skeleton={<SkeletonRows widths={[7, 8, 2, 4, 6, 3]} />}
        empty={{
          title: "No shifts posted yet.",
          text: "Post the first one. Nurses see it at once.",
          action: (
            <Button variant="primary" onClick={openForm}>
              Post a shift
            </Button>
          ),
        }}
      >
        <ul className="shifts act-below cols-agency-shifts has-pick" aria-labelledby="shifts-h">
          {list.rows.map((shift) => (
            <li key={shift.id} data-testid="shift-list-item" className={rowClass(marked.has(shift.id), selection.selected.has(shift.id))}>
              <span className="pick">{shift.status === "filled" && <SelectBox shiftId={shift.id} selection={selection} />}</span>
              <ShiftWhen date={shift.date} startTime={shift.startTime} endTime={shift.endTime} />
              <div className="what">
                <span className="role">{shift.role}</span>
                <span className="status">
                  <Tag>{shift.status}</Tag> {shift.reopened && <Tag tone="bad">cancelled</Tag>}
                </span>
                {shift.claimedBy ? (
                  <span className="nurse">
                    <PersonName id={shift.claimedBy} people={people} kind="nurse" />
                  </span>
                ) : (
                  <span className="nurse muted">Nobody yet</span>
                )}
                <ShiftId id={shift.id} />
              </div>
              <div className="act">{shift.status === "filled" && <CancelPair shiftId={shift.id} date={shift.date} startTime={shift.startTime} now={now} onDone={cancelled} />}</div>
            </li>
          ))}
        </ul>
      </ListBody>
    </Section>
  );
}
