"use client";

// Section 6 of the admin page: the email log. Every notification the server built (a claim, a cancel, a credential review)
// is kept here with who it is for and the exact text, and what became of it: held, sent or failed. With no sending service
// (README, "What's needed to go live") each one is held; with a demo inbox they are sent to one test address, and the list still
// shows the intended recipient. The search, the kind and status filters, the sort and the paging run on the server.

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { EMAIL_KIND_LABELS, emailModeText, emailReasonText, type EmailKind, type EmailMode, type EmailRow, type EmailStatus } from "@/lib/client/admin";
import { api } from "@/lib/client/api";
import { sortOptions } from "@/lib/client/fetch-list";
import { ALL, toApiQuery, type ListConfig } from "@/lib/client/list-state";
import { formatStamp } from "@/lib/client/shift-time";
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
import { Tag } from "@/components/ui/tag";
import { TableFrame } from "./table-frame";
import { useFilterCounts } from "./use-filter-counts";

const KINDS = ["shift-claimed", "shift-cancelled", "credential-reviewed"] as const satisfies readonly EmailKind[];
const STATUSES = ["held", "sent", "failed"] as const satisfies readonly EmailStatus[];

export const EMAILS_LIST: ListConfig = {
  prefix: "emails",
  filterParam: "kind",
  filters: KINDS,
  defaultSort: "-createdAt",
  sorts: ["createdAt", "kind", "status", "subject", "recipientName"],
  defaultRows: 10,
};

// When it was built and its kind are the subject's second line, with no heading of their own: the select sorts by them.
const SORTS = sortOptions([
  { field: "createdAt", asc: "Oldest first", desc: "Newest first" },
  { field: "recipientName", asc: "Recipient A to Z", desc: "Recipient Z to A" },
  { field: "subject", asc: "Subject A to Z", desc: "Subject Z to A" },
  { field: "kind", asc: "Kind A to Z", desc: "Kind Z to A" },
  { field: "status", asc: "Status A to Z", desc: "Status Z to A" },
]);

const STATUS_KEY = `${EMAILS_LIST.prefix}.status`;
const PAGE_KEY = `${EMAILS_LIST.prefix}.page`;

/** The status filter lives in the address beside the list's own keys (`emails.status`), so Back and "open in a new tab" keep it. */
function useStatusFilter(): { status: string; go: (status: string) => void } {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const value = params.get(STATUS_KEY) ?? ALL;
  const status = (STATUSES as readonly string[]).includes(value) ? value : ALL;
  const go = (next: string) => {
    const out = new URLSearchParams(params.toString());
    if (next === ALL) out.delete(STATUS_KEY);
    else out.set(STATUS_KEY, next);
    out.delete(PAGE_KEY);
    const text = out.toString();
    router.push(text ? `${pathname}?${text}` : pathname, { scroll: false });
  };
  return { status, go };
}

export function EmailsSection() {
  const { state, href, go } = useListUrl(EMAILS_LIST);
  const { status, go: goStatus } = useStatusFilter();
  const { tick } = usePageSync();
  const [mode, setMode] = useState<EmailMode | undefined>();
  const dates = useRecordsWindow("emails");

  const query = { ...toApiQuery(state, EMAILS_LIST), ...(status === ALL ? {} : { status }), ...dates.query };
  const list = useListData<EmailRow>({
    queryKey: JSON.stringify(query),
    refreshKey: tick,
    load: async (signal) => {
      const { data, total } = await api.get<{ emails?: EmailRow[]; mode?: EmailMode }>("/api/emails", query, { signal });
      setMode(data.mode);
      const rows = data.emails ?? [];
      return { rows, total: total ?? rows.length };
    },
  });
  useClampPage(list, state, go);
  const counts = useFilterCounts({ path: "/api/emails", param: "kind", values: KINDS, q: state.q, tick, extra: { ...(status === ALL ? {} : { status }), ...dates.query } });

  useReportUpdated(list.updatedAt);

  const narrowing = Number(state.filter !== ALL) + Number(status !== ALL) + Number(dates.on);

  return (
    <Section
      id="emails"
      title="Emails"
      hint={emailModeText(mode)}
    >
      <ListBar label="Emails" filters={narrowing}>
        <StatusFilter
          label="Filter emails by kind"
          current={state.filter}
          href={(filter) => href({ filter })}
          items={[{ value: ALL, label: "all", count: counts?.[ALL] }, ...KINDS.map((kind) => ({ value: kind, label: EMAIL_KIND_LABELS[kind], count: counts?.[kind] }))]}
        />
        <label className="bar-more">
          <span className="sr-only">Filter emails by status</span>
          <select className="select" name={STATUS_KEY} value={status} onChange={(event) => goStatus(event.target.value)}>
            <option value={ALL}>Any status</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <SearchField name="emails.q" label="Search emails" placeholder="Search recipient or subject" value={state.q} onSearch={(q) => go({ q }, { replace: true })} />
        <DateWindowControl prefix="emails" kind="records" label="emails" window={dates.window} go={dates.go} />
        <SortSelect always label="emails" name="emails.sort" value={state.sort} options={SORTS} onSort={(sort) => go({ sort })} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={dates.range} />} />
        <Pager state={state} total={list.total} label="emails" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
      </ListBar>
      <TableFrame busy={list.refreshing}>
        <table className="tt tt-fit mails">
          <thead>
            <tr>
              <SortHeader field="recipientName" label="To" current={state.sort} onSort={(sort) => go({ sort })} />
              <SortHeader field="subject" label="Subject" current={state.sort} onSort={(sort) => go({ sort })} />
              <SortHeader field="status" label="Status" current={state.sort} onSort={(sort) => go({ sort })} />
            </tr>
          </thead>
          <tbody>
            {list.rows.map((row) => (
              <tr key={row.id}>
                <td>
                  {row.recipientName}
                  <span className="sub mono address">{row.recipientAddress}</span>
                </td>
                <td className="mail-cell">
                  <details className="mail">
                    <summary>{row.subject}</summary>
                    <div className="mail-body">{row.body}</div>
                    <p className="sub">
                      {row.shiftId ? (
                        <>
                          About shift <ShiftId id={row.shiftId} />
                        </>
                      ) : (
                        row.credentialId && <>About credential {row.credentialId}</>
                      )}
                    </p>
                  </details>
                  <span className="sub">
                    <Tag tone="neutral">{EMAIL_KIND_LABELS[row.kind] ?? row.kind}</Tag>{" "}
                    <time className="mono" dateTime={row.createdAt}>
                      {formatStamp(row.createdAt)}
                    </time>
                  </span>
                </td>
                <td>
                  <Tag>{row.status}</Tag>
                  <span className="sub">{emailReasonText(row.status, row.reason)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFrame>
      <ListBody
        data={list}
        subject="emails"
        noun={narrowing - Number(dates.on) > 0 ? "emails with those filters" : "emails"}
        q={state.q}
        searchHint="Search finds a recipient's name or address, or a word of the subject."
        filtered={narrowing > 0}
        dated={dates.dated}
        empty={{ title: "No emails yet.", text: "When a nurse claims or cancels a shift, or a credential is reviewed, its email is kept here." }}
        skeleton={<SkeletonRows widths={[9, 12, 6]} />}
        onClearSearch={() => go({ q: "" })}
        onRetry={list.reload}
      >
        {null}
      </ListBody>
    </Section>
  );
}
