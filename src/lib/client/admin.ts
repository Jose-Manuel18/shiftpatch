// What the admin page needs to know, with no React in it: the shapes of the lists only the admin reads, the words of the
// status badge, the review messages, the export links, and the small formatting rules. The rules are tested alone.

import { buildUrl, type Query } from "./api";
import { ALL, type ListState } from "./list-state";
import type { Credential } from "./types";

/** One row of `GET /api/audit-log`. `actorId` and `actorName` are null for a failed sign-in with no account. */
export type AuditEntry = {
  id: number | string;
  createdAt: string;
  actorId: string | null;
  actorName: string | null;
  action: string;
  outcome: "ok" | "denied";
  target: string | null;
  detail: unknown;
};

export type EmailKind = "shift-claimed" | "shift-cancelled" | "credential-reviewed";
export type EmailStatus = "held" | "sent" | "failed";

/** One row of `GET /api/emails`: a notification the server built, with what became of it. Nothing is sent today, so every one is `held`. */
export type EmailRow = {
  id: number | string;
  createdAt: string;
  recipientId: string;
  recipientName: string;
  recipientAddress: string;
  kind: EmailKind;
  subject: string;
  body: string;
  shiftId: string | null;
  credentialId: string | null;
  status: EmailStatus;
  reason: string | null;
};

/** The words of an email kind in the filter and the table. */
export const EMAIL_KIND_LABELS: Record<EmailKind, string> = {
  "shift-claimed": "claimed",
  "shift-cancelled": "cancelled",
  "credential-reviewed": "credential",
};

/** Which sending mode the server is in: nothing sent, everything to one demo inbox, or to the real recipients. Never an address. */
export type EmailMode = "log-only" | "demo-inbox" | "live";

/** The section's one line about what happens to an email, for the mode the server reports. Before the first answer: what the list is. */
export function emailModeText(mode: EmailMode | undefined): string {
  if (mode === "log-only") return "Held, not sent: no email service is connected yet, so each notification waits here exactly as it would be sent.";
  if (mode === "demo-inbox") return "Demo mode: every email is sent to one test inbox, not to the recipient shown. Sample addresses are never emailed directly.";
  if (mode === "live") return "Each email is sent to the recipient shown. Sample addresses, such as example.com, are held.";
  return "Every notification the app built, and what became of it.";
}

/** Why an email has the status it has, in plain words. An unknown reason is shown as the server sent it. */
export function emailReasonText(status: string, reason: string | null): string {
  if (reason === "no-sending-service") return "No sending service is connected";
  if (reason === "reserved-address") return "Reserved address: it can never receive mail";
  if (reason === "daily-cap") return "Daily sending limit reached";
  if (reason === "sending") return "Being sent";
  if (reason === "demo-inbox") return "Sent to the demo inbox, not to this address";
  if (reason === "timeout") return "Could not send: no answer in time";
  if (reason === "http-401") return "Could not send: the service refused our key";
  if (reason === "http-429") return "Could not send: the service's own limit was reached";
  if (status === "failed" && reason) return `Could not send (${reason})`;
  return reason ?? (status === "sent" ? "Sent to the recipient" : "");
}

export type ReviewDecision = "approved" | "rejected";

/** The fixed success lines of DESIGN.md "Copy voice". The server's refusal ("Credential was already reviewed") goes in the banner as it is. */
export const REVIEW_MESSAGES: Record<ReviewDecision, string> = {
  approved: "Credential approved",
  rejected: "Credential rejected",
};

/** Only a credential nobody has reviewed yet can be approved or rejected. */
export const canReview = (credential: Pick<Credential, "status">): boolean => credential.status === "pending";

/**
 * The words inside `admin-shift-status-badge` (PENDING.md item 3). The real status, always. An open shift that a cancel
 * reopened also carries `cancelled`, so the badge reads "open cancelled". A filled shift never does: the mark goes away
 * when a nurse claims the shift again.
 */
export function badgeWords(status: string, reopened: boolean): string[] {
  return status === "open" && reopened ? [status, "cancelled"] : [status];
}

/** The most shift ids `GET /api/cancellations?shiftId=` takes, and its page size. */
export const CANCELLATIONS_PAGE = 100;
/** A shift cancelled again and again could fill more than one page of answers. This many pages is plenty for 25 to 100 rows. */
const MAX_CANCELLATION_PAGES = 5;

type GetPage = (query: Query) => Promise<{ data: unknown; total: number | undefined }>;

/**
 * Which of these open shifts were reopened by a cancel: one `GET /api/cancellations?shiftId=` call with the page's open
 * ids. Another page is asked for only when the answer says there are more cancellations than it held.
 */
export async function reopenedShiftIds(openIds: readonly string[], get: GetPage): Promise<Set<string>> {
  const found = new Set<string>();
  if (openIds.length === 0) return found;
  const shiftId = openIds.slice(0, CANCELLATIONS_PAGE).join(",");
  for (let page = 0; page < MAX_CANCELLATION_PAGES; page += 1) {
    const { data, total } = await get({ shiftId, limit: CANCELLATIONS_PAGE, offset: page * CANCELLATIONS_PAGE });
    const rows = cancellationsOf(data);
    for (const row of rows) found.add(row);
    const seen = (page + 1) * CANCELLATIONS_PAGE;
    if (rows.length < CANCELLATIONS_PAGE || total === undefined || total <= seen || found.size >= openIds.length) break;
  }
  return found;
}

/** The shift ids out of a cancellations answer. Anything not shaped like one is dropped. */
function cancellationsOf(data: unknown): string[] {
  if (typeof data !== "object" || data === null || !("cancellations" in data) || !Array.isArray(data.cancellations)) return [];
  const ids: string[] = [];
  for (const row of data.cancellations as unknown[]) {
    if (typeof row === "object" && row !== null && "shiftId" in row && typeof row.shiftId === "string") ids.push(row.shiftId);
  }
  return ids;
}

/**
 * The numbers of a status filter, each from `X-Total-Count` of a `limit=1` request (DESIGN.md "Counts"). "all" is their sum,
 * so it costs no request of its own and can never disagree with the values beside it.
 */
export async function countByValue(values: readonly string[], count: (value: string) => Promise<number>): Promise<Record<string, number>> {
  const entries = await Promise.all(values.map(async (value) => [value, await count(value)] as const));
  const counts: Record<string, number> = Object.fromEntries(entries);
  counts[ALL] = entries.reduce((sum, [, n]) => sum + n, 0);
  return counts;
}

const two = (value: number) => String(value).padStart(2, "0");

/** The viewer's zone as the audit log's hint names it: `UTC−04:00`, `UTC+05:30`. `offsetMinutes` is `-date.getTimezoneOffset()`. */
export function zoneLabel(offsetMinutes: number): string {
  const sign = offsetMinutes < 0 ? "−" : "+";
  const abs = Math.abs(offsetMinutes);
  return `UTC${sign}${two(Math.floor(abs / 60))}:${two(abs % 60)}`;
}

/** An audit entry's detail as one line, as the server sent it. Nothing for no detail. The full text goes in `title`. */
export function detailText(detail: unknown): string {
  if (detail === null || detail === undefined) return "";
  if (typeof detail === "object" && Object.keys(detail).length === 0) return "";
  return JSON.stringify(detail);
}

/** The actor of an audit line: their name, their id when there is no name, and "Not signed in" for a failed sign-in with no account. */
export function actorText(entry: Pick<AuditEntry, "actorId" | "actorName">): { text: string; known: boolean } {
  if (entry.actorName) return { text: entry.actorName, known: true };
  if (entry.actorId) return { text: entry.actorId, known: true };
  return { text: "Not signed in", known: false };
}

/** The "Export CSV" link of the audit log: the route with the list's own search, outcome and sort, and no paging, so the file holds every matching line. */
export const auditExportHref = (state: Pick<ListState, "q" | "filter" | "sort">): string =>
  buildUrl("/api/audit-log/export", { q: state.q.trim(), outcome: state.filter === ALL ? undefined : state.filter, sort: state.sort });
