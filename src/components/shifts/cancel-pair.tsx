"use client";

// The cancel pair (DESIGN.md "The cancel pair"): a reason select that is already set, and "Cancel shift". One click on the
// button cancels with the reason shown. There is no confirm dialog. For an agency (and the admin) the reason starts as
// `no-show` when the shift has started and `advance` when it has not. For a nurse it is always `advance` (`preset`). The
// reason is never blank, and the button is never disabled. When an agency or the admin picks `advance` on a shift that has
// started, a one-line hint says to pick it only if notice came before the start. It never blocks the cancel. A nurse never
// gets the hint: her reason starts on `advance`, so it would sit under every started shift she holds.

import { useId, useState } from "react";
import { api } from "@/lib/client/api";
import { CANCEL_REASONS, LATE_ADVANCE_HINT, defaultCancelReason, showLateAdvanceHint } from "@/lib/client/shift-time";
import type { CancelReason } from "@/lib/client/types";
import { useAction } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";

type Props = {
  shiftId: string;
  date: string;
  startTime: string;
  /** The device clock, from the list (one timer for the whole list, not one per row). Not needed with a `preset`. */
  now?: Date;
  /** The reason the select starts on, whatever the date: a nurse who gives a shift back is giving advance notice. */
  preset?: CancelReason;
  /** The cancel finished, whichever way. The list refreshes so the row shows the truth. */
  onDone: (shiftId: string, cancelled: boolean) => void;
};

export function CancelPair({ shiftId, date, startTime, now, preset, onDone }: Props) {
  const { run, busy, active } = useAction();
  const [chosen, setChosen] = useState<CancelReason | undefined>();
  const reason = chosen ?? preset ?? (now ? defaultCancelReason({ date, startTime }, now) : "advance");
  const hintId = useId();
  const hint = showLateAdvanceHint({ date, startTime }, reason, now, preset);

  async function cancel() {
    if (active()) return;
    const result = await run(() => api.post(`/api/shifts/${shiftId}/cancel`, { reason }), "Shift cancelled");
    onDone(shiftId, result !== undefined);
  }

  return (
    <>
      <label>
        <span className="sr-only">Reason for cancelling {shiftId}</span>
        <select
          className="select"
          name="reason"
          value={reason}
          aria-describedby={hint ? hintId : undefined} onChange={(event) => setChosen(event.target.value as CancelReason)}>
          {CANCEL_REASONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      <Button variant="danger" busy={busy} onClick={cancel} data-testid="shift-cancel-button">
        Cancel shift
      </Button>
      {hint && (
        <span id={hintId} className="cancel-hint">
          {LATE_ADVANCE_HINT}
        </span>
      )}
    </>
  );
}
