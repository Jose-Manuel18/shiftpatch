"use client";

// Section 4 of the admin page: the audit log. Years of history is one page of 10 rows with a count; the search, the outcome
// filter, the sort and the paging all run on the server, and "Export CSV" downloads every matching line (README, "CSV export").

import { track } from "@/lib/client/analytics";
import { useSyncExternalStore } from "react";
import { actorText, auditExportHref, detailText, zoneLabel, type AuditEntry } from "@/lib/client/admin";
import { formatStamp } from "@/lib/client/shift-time";
import { fetchList, sortOptions } from "@/lib/client/fetch-list";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { BarSpacer, CountText, ListBar, Pager, SearchField, StatusFilter } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { Section } from "@/components/list/section";
import { SortHeader } from "@/components/list/sort-header";
import { SortSelect } from "@/components/list/sort-select";
import { usePageSync, useReportUpdated } from "@/components/list/sync";
import { DateWindowControl, WindowCount, useRecordsWindow } from "@/components/list/date-window";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useListData, useListUrl } from "@/components/list/use-list";
import { ShiftId } from "@/components/shifts/shift-cells";
import { DownloadIcon } from "@/components/ui/icons";
import { Tag } from "@/components/ui/tag";
import { TableFrame } from "./table-frame";
import { useFilterCounts } from "./use-filter-counts";

const OUTCOMES = ["ok", "denied"] as const;

export const AUDIT_LIST: ListConfig = {
  prefix: "audit",
  filterParam: "outcome",
  filters: OUTCOMES,
  defaultSort: "-createdAt",
  sorts: ["createdAt", "action", "actorName"],
  defaultRows: 10,
};

// The action is the actor's second line, with no heading of its own: the select sorts by it.
const SORTS = sortOptions([
  { field: "createdAt", asc: "Oldest first", desc: "Newest first" },
  { field: "actorName", asc: "Actor A to Z", desc: "Actor Z to A" },
  { field: "action", asc: "Action A to Z", desc: "Action Z to A" },
]);

const SHIFT_ID = /^shift-\d+$/;

const noSubscription = () => () => undefined;

/** The viewer's zone, named once the page is in the browser (the server renders in another one, so it prints nothing). */
function useZone(): string | undefined {
  return useSyncExternalStore(
    noSubscription,
    () => zoneLabel(-new Date().getTimezoneOffset()),
    () => undefined,
  );
}

export function AuditSection() {
  const { state, href, go } = useListUrl(AUDIT_LIST);
  const { tick } = usePageSync();
  const zone = useZone();
  const dates = useRecordsWindow("audit");

  const query = { ...toApiQuery(state, AUDIT_LIST), ...dates.query };
  const list = useListData<AuditEntry>({
    queryKey: JSON.stringify(query),
    refreshKey: tick,
    load: (signal) => fetchList<AuditEntry>("/api/audit-log", "entries", query, signal),
  });
  useClampPage(list, state, go);
  const counts = useFilterCounts({ path: "/api/audit-log", param: "outcome", values: OUTCOMES, q: state.q, tick, extra: dates.query });

  useReportUpdated(list.updatedAt);

  return (
    <Section
      id="audit-log"
      title="Audit log"
      hint={`Every change and every refused attempt, newest first. Times are in your time zone${zone ? `, ${zone}` : ""}. The file holds every matching line, not only this page.`}
    >
      <ListBar label="Audit log" filters={Number(state.filter !== ALL) + Number(dates.on)}>
        <StatusFilter
          label="Filter the audit log by outcome"
          current={state.filter}
          href={(filter) => href({ filter })}
          items={[{ value: ALL, label: "all", count: counts?.[ALL] }, ...OUTCOMES.map((outcome) => ({ value: outcome, label: outcome, count: counts?.[outcome] }))]}
        />
        <SearchField name="audit.q" label="Search the audit log" placeholder="Search actor, action or target" value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <DateWindowControl prefix="audit" kind="records" label="the audit log" window={dates.window} go={dates.go} />
        <SortSelect always label="the audit log" name="audit.sort" value={state.sort} options={SORTS} onSort={(sort) => go({ sort })} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={dates.range} />} />
        <Pager state={state} total={list.total} label="audit log" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
        <a className="btn" href={auditExportHref(state, dates.query)} onClick={() => track.exportDownloaded("audit_log")}>
          <DownloadIcon />
          Export CSV
        </a>
      </ListBar>
      <TableFrame busy={list.refreshing}>
        <table className="tt tt-fit" data-testid="audit-log-table">
          <thead>
            <tr>
              <SortHeader field="createdAt" label="Time" current={state.sort} onSort={(sort) => go({ sort })} />
              <SortHeader field="actorName" label="Actor and action" current={state.sort} onSort={(sort) => go({ sort })} />
              <th scope="col">Outcome</th>
            </tr>
          </thead>
          <tbody>
            {list.rows.map((entry) => {
              const actor = actorText(entry);
              const detail = detailText(entry.detail);
              return (
                <tr key={entry.id}>
                  <td className="m">
                    <time dateTime={entry.createdAt}>{formatStamp(entry.createdAt)}</time>
                  </td>
                  <td>
                    <span className={actor.known ? "strong" : "muted"}>{actor.text}</span>
                    <span className="sub mono what">
                      {entry.action}
                      {entry.target && <> {SHIFT_ID.test(entry.target) ? <ShiftId id={entry.target} /> : entry.target}</>}
                    </span>
                    {detail && (
                      <span className="sub detail" title={detail}>
                        {detail}
                      </span>
                    )}
                  </td>
                  <td>
                    <Tag>{entry.outcome}</Tag>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableFrame>
      <ListBody
        data={list}
        subject="audit log lines"
        noun={state.filter === ALL ? "audit log lines" : `${state.filter} audit log lines`}
        q={state.q}
        searchHint="Search finds an actor's name, an action or a target."
        filtered={state.filter !== ALL}
        dated={dates.dated}
        empty={{ title: "Nothing logged yet.", text: "Every change and every refused attempt shows here as it happens." }}
        skeleton={<SkeletonRows widths={[8, 12, 3]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        {null}
      </ListBody>
    </Section>
  );
}
