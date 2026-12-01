// Cancelling several shifts with one reason (DESIGN.md "Selection"). There is no bulk route: the screen sends one
// `POST /api/shifts/:id/cancel` per selected shift, a few at a time, and shows ONE banner that says what happened, with the
// server's exact words for each refusal. Approving credentials has no bulk version on purpose: each one means somebody read
// the document (AGENTS.md rule 30). No React in this file, so the rules are tested alone.

import { ApiError } from "./api";
import { defaultCancelReason } from "./shift-time";
import type { CancelReason } from "./types";

/** The most shifts one bulk cancel takes: a whole page at the largest page size, never more. */
export const BULK_LIMIT = 100;
/** How many cancel requests run at once. Few enough for the server, enough to finish a page in a moment. */
export const BULK_CONCURRENCY = 4;
/** How many ids a refusal line names before it says "and N more". */
const NAMED_IDS = 5;

export type BulkResult = { id: string; ok: true } | { id: string; ok: false; message: string; status: number };

export type BulkOutcome = {
  /** One per shift that was tried, in the order they were picked. */
  results: BulkResult[];
  /** The ids never sent, because the session ended partway (a 401). */
  notSent: string[];
};

export type CancelOne = (id: string, reason: CancelReason) => Promise<unknown>;

/**
 * Sends one cancel per id, at most `concurrency` at a time, and collects every answer. A refusal does not stop the others:
 * each shift is its own decision. Only a 401 stops, because every later request would fail the same way and the person is
 * already being sent back to sign-in.
 */
export async function runBulkCancel(options: {
  ids: readonly string[];
  reason: CancelReason;
  cancel: CancelOne;
  concurrency?: number;
  /** F20: called after each answer, with how many have answered and how many were sent in all ("Cancelling 8 of 25"). */
  onProgress?: (done: number, total: number) => void;
}): Promise<BulkOutcome> {
  const ids = [...new Set(options.ids)].slice(0, BULK_LIMIT);
  const workers = Math.max(1, Math.min(options.concurrency ?? BULK_CONCURRENCY, ids.length));
  const results = new Map<string, BulkResult>();
  let next = 0;
  let stopped = false;

  async function worker() {
    while (!stopped) {
      const at = next++;
      if (at >= ids.length) return;
      const id = ids[at];
      try {
        await options.cancel(id, options.reason);
        results.set(id, { id, ok: true });
        options.onProgress?.(results.size, ids.length);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          stopped = true;
          return;
        }
        const status = error instanceof ApiError ? error.status : 0;
        const message = error instanceof Error ? error.message : "Something went wrong.";
        results.set(id, { id, ok: false, message, status });
        options.onProgress?.(results.size, ids.length);
        if (status === 401) stopped = true;
      }
    }
  }

  await Promise.all(Array.from({ length: workers }, worker));
  return {
    results: ids.flatMap((id) => (results.has(id) ? [results.get(id)!] : [])),
    notSent: ids.filter((id) => !results.has(id)),
  };
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** `shift-2, shift-5`, or `shift-2, shift-5, shift-9, shift-11, shift-12 and 3 more`. */
function nameIds(ids: string[]): string {
  if (ids.length <= NAMED_IDS) return ids.join(", ");
  return `${ids.slice(0, NAMED_IDS).join(", ")} and ${ids.length - NAMED_IDS} more`;
}

/**
 * The one banner for a whole bulk cancel. All cancelled: a flat success line. Otherwise a refusal, never softened: how many
 * went through, then each distinct server message with the shifts it was about. A refusal anywhere makes the banner a refusal,
 * so a screen reader hears it as an alert and nobody reads a partial result as a success.
 */
export function summarize(outcome: BulkOutcome): { kind: "ok" | "bad"; message: string } {
  const { results, notSent } = outcome;
  const cancelled = results.filter((result) => result.ok).length;
  const refused = results.filter((result): result is Extract<BulkResult, { ok: false }> => !result.ok);

  if (refused.length === 0 && notSent.length === 0) {
    return { kind: "ok", message: cancelled === 1 ? "Shift cancelled" : `${cancelled} shifts cancelled` };
  }

  // Each distinct message once, in the order it first appeared, with its shifts.
  const groups = new Map<string, string[]>();
  for (const result of refused) groups.set(result.message, [...(groups.get(result.message) ?? []), result.id]);
  const lines = [...groups].map(([message, ids]) => `${message} (${nameIds(ids)})`);

  const total = results.length + notSent.length;
  const head = cancelled === 0 ? `No shifts cancelled of ${total}.` : `${cancelled} of ${total} ${plural(total, "shift", "shifts")} cancelled.`;
  const parts = [head];
  if (lines.length > 0) parts.push(`Not cancelled: ${lines.join("; ")}.`);
  if (notSent.length > 0) parts.push(`${notSent.length} not sent.`);
  return { kind: "bad", message: parts.join(" ") };
}

/**
 * The reason one bulk cancel starts on: `no-show` when every selected shift has already started, `advance` otherwise. The
 * same rule as each row's own preset, applied to the group (DESIGN.md "The cancel pair"). The person can still change it.
 */
export function bulkDefaultReason(shifts: readonly { date: string; startTime: string }[], now: Date): CancelReason {
  if (shifts.length === 0) return "advance";
  return shifts.every((shift) => defaultCancelReason(shift, now) === "no-show") ? "no-show" : "advance";
}

/** "shift" or "shifts", for "3 filled shifts selected". */
export const shiftWord = (count: number) => plural(count, "shift", "shifts");
/** "Cancel 3 shifts", "Cancel 1 shift". */
export const cancelText = (count: number) => `Cancel ${count} ${plural(count, "shift", "shifts")}`;
/** F20: the second step of a bulk cancel of more than one shift. */
export const confirmText = (count: number) => `Confirm cancel ${count} ${plural(count, "shift", "shifts")}`;
/** F20: what the bar says while the cancels run. */
export const progressText = (done: number, total: number) => `Cancelling ${Math.min(done + 1, total)} of ${total}…`;
/** F20: one shift is cancelled in one click (rule 32). More than one asks once more, inline, because many nurses are told at once. */
export const needsConfirm = (count: number) => count > 1;

/** Ticks or unticks one id. The selection never grows past `BULK_LIMIT`. */
export function toggleId(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else if (next.size < BULK_LIMIT) next.add(id);
  return next;
}

/** The "select all on this page" box: every id is selected, or none (any other state clears it first). */
export function toggleAll(selected: ReadonlySet<string>, pageIds: readonly string[]): Set<string> {
  const all = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  return all ? new Set() : new Set(pageIds.slice(0, BULK_LIMIT));
}

export type CheckState = "none" | "some" | "all";
export const checkState = (selected: ReadonlySet<string>, pageIds: readonly string[]): CheckState => {
  const count = pageIds.filter((id) => selected.has(id)).length;
  return count === 0 ? "none" : count === pageIds.length ? "all" : "some";
};
