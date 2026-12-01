"use client";

// Selecting filled shifts on a list and cancelling them together (DESIGN.md "Selection"; agency and admin shift lists). The
// selection is the current page only: any change of query or page clears it. While rows are ticked the list does not refresh,
// so nothing moves under a ticked box. There is no bulk route, so the cancels go out one by one (`runBulkCancel`) and ONE
// banner says what happened, with the server's exact words for each refusal.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/client/api";
import {
  bulkDefaultReason,
  cancelText,
  checkState,
  confirmText,
  needsConfirm,
  progressText,
  runBulkCancel,
  shiftWord,
  summarize,
  toggleAll,
  toggleId,
  type BulkOutcome,
} from "@/lib/client/bulk-cancel";
import { CANCEL_REASONS } from "@/lib/client/shift-time";
import type { CancelReason, Shift } from "@/lib/client/types";
import { useBanner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { BarSpacer, ListBar } from "@/components/list/list-bar";

export type Selection = {
  /** The ids ticked. */
  selected: ReadonlySet<string>;
  toggle: (id: string) => void;
  /** Ticks every id given (the filled rows of this page), or clears them when all were ticked. */
  toggleAll: (pageIds: readonly string[]) => void;
  clear: () => void;
};

/** The ticked ids of one list page. `resetKey` is anything that changes when the page does (query, page, sort, dates): it clears the selection. */
export function useSelection(resetKey: string): Selection {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [seen, setSeen] = useState(resetKey);
  if (seen !== resetKey) {
    setSeen(resetKey);
    setSelected(new Set());
  }
  const toggle = useCallback((id: string) => setSelected((current) => toggleId(current, id)), []);
  const toggleEvery = useCallback((pageIds: readonly string[]) => setSelected((current) => toggleAll(current, pageIds)), []);
  const clear = useCallback(() => setSelected(new Set()), []);
  return { selected, toggle, toggleAll: toggleEvery, clear };
}

/** A box on a filled row. Its name says which shift it is. */
export function SelectBox({ shiftId, selection }: { shiftId: string; selection: Selection }) {
  return (
    <label className="pick-hit">
      <input className="check-box" type="checkbox" name="select" checked={selection.selected.has(shiftId)} onChange={() => selection.toggle(shiftId)} aria-label={`Select ${shiftId}`} />
    </label>
  );
}

/** The box in the heading row: every filled shift of this page, or none. Half-ticked when only some are. */
export function SelectAllBox({ pageIds, selection, label }: { pageIds: readonly string[]; selection: Selection; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const state = checkState(selection.selected, pageIds);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "some";
  }, [state]);
  if (pageIds.length === 0) return null;
  return (
    <label className="pick-hit">
      <input ref={ref} className="check-box" type="checkbox" name="select-all" checked={state === "all"} onChange={() => selection.toggleAll(pageIds)} aria-label={label} />
    </label>
  );
}

/** The classes of a row: marker tint when it just changed, and a quiet fill while it is ticked. */
export const rowClass = (changed: boolean, picked: boolean): string | undefined => [changed ? "is-new" : "", picked ? "is-picked" : ""].filter(Boolean).join(" ") || undefined;

type BarProps = {
  /** The selected shifts, as loaded (so each one's start can set the reason). */
  shifts: readonly Shift[];
  /** The device clock, from the list. */
  now: Date;
  /** Every cancel has answered. The page marks the rows, asks every list again and clears the selection. */
  onDone: (outcome: BulkOutcome) => void;
  onClear: () => void;
  /** The section's own main button, which stays at the right end (agency: "Post a shift"). */
  children?: ReactNode;
};

/**
 * The bar that replaces the filters while shifts are ticked: how many, one reason for all of them, "Cancel 3 shifts" and
 * "Clear selection". One ticked shift cancels in one click (rule 32). F20: more than one asks once more, inline, as Delete does:
 * "Cancel 3 shifts" turns into "Confirm cancel 3 shifts" and "Keep selected" (Escape keeps them too), because every one of those
 * nurses is told at once. While the cancels run the bar says "Cancelling 8 of 25…". The button is never disabled; a second
 * click while the cancels run is ignored.
 */
export function BulkBar({ shifts, now, onDone, onClear, children }: BarProps) {
  const banner = useBanner();
  const [chosen, setChosen] = useState<CancelReason | undefined>();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | undefined>();
  const running = useRef(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const reason = chosen ?? bulkDefaultReason(shifts, now);
  const count = shifts.length;

  // The question takes focus when it appears, and gives it back to "Cancel N shifts" when kept.
  useEffect(() => {
    if (asking) confirmRef.current?.focus();
    else if (returnFocus.current) startRef.current?.focus();
    returnFocus.current = false;
  }, [asking]);

  // A change of selection while asking is a new question: start again from "Cancel N shifts".
  const [seenCount, setSeenCount] = useState(count);
  if (seenCount !== count) {
    setSeenCount(count);
    setAsking(false);
  }

  function keep() {
    returnFocus.current = true;
    setAsking(false);
  }

  async function cancelAll() {
    if (running.current || count === 0) return;
    running.current = true;
    banner.clear();
    setBusy(true);
    setProgress({ done: 0, total: count });
    try {
      const outcome = await runBulkCancel({
        ids: shifts.map((shift) => shift.id),
        reason,
        cancel: (id, why) => api.post(`/api/shifts/${id}/cancel`, { reason: why }),
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const summary = summarize(outcome);
      // A 401 sends the person to sign-in with the server's own words. Nothing else to say here.
      if (outcome.results.some((result) => !result.ok && result.status === 401)) return;
      if (summary.kind === "ok") banner.success(summary.message);
      else banner.error(summary.message);
      onDone(outcome);
    } finally {
      running.current = false;
      setBusy(false);
      setAsking(false);
      setProgress(undefined);
    }
  }

  return (
    <ListBar label="Selected shifts">
      <span className="count" aria-live="polite">
        {progress ? (
          progressText(progress.done, progress.total)
        ) : (
          <>
            <b>{count}</b> filled {shiftWord(count)} selected
          </>
        )}
      </span>
      <label>
        <span className="sr-only">Reason for cancelling the selected shifts</span>
        <select className="select" name="reason" value={reason} onChange={(event) => setChosen(event.target.value as CancelReason)}>
          {CANCEL_REASONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      {asking ? (
        <span
          className="delete-ask"
          role="group"
          aria-label={`${cancelText(count)}?`}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !running.current) keep();
          }}
        >
          <Button ref={confirmRef} variant="danger" busy={busy} onClick={cancelAll}>
            {confirmText(count)}
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              if (!running.current) keep();
            }}
          >
            Keep selected
          </Button>
        </span>
      ) : (
        <Button ref={startRef} variant="danger" busy={busy} onClick={() => (needsConfirm(count) ? setAsking(true) : void cancelAll())}>
          {cancelText(count)}
        </Button>
      )}
      <BarSpacer />
      <Button
        variant="quiet"
        onClick={() => {
          if (!running.current) onClear();
        }}
      >
        Clear selection
      </Button>
      {children}
    </ListBar>
  );
}
