"use client";

// The cancel pair (DESIGN.md "The cancel pair"): a reason select that is already set, and "Cancel shift". One click on the
// button cancels with the reason shown. There is no confirm dialog. For an agency (and the admin) the reason starts as
// `no-show` when the shift has started and `advance` when it has not. The reason is never blank, and the button is never disabled.

import { useState } from "react";
import { api } from "@/lib/client/api";
import { CANCEL_REASONS, defaultCancelReason, type CancelReason } from "@/lib/client/shift-time";
import { useAction } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";

type Props = {
  shiftId: string;
  date: string;
  startTime: string;
  /** The device clock, from the list (one timer for the whole list, not one per row). */
  now: Date;
  /** The cancel finished, whichever way. The list refreshes so the row shows the truth. */
  onDone: (shiftId: string, cancelled: boolean) => void;
};

export function CancelPair({ shiftId, date, startTime, now, onDone }: Props) {
  const { run, busy } = useAction();
  const [chosen, setChosen] = useState<CancelReason | undefined>();
  const reason = chosen ?? defaultCancelReason({ date, startTime }, now);

  async function cancel() {
    const result = await run(() => api.post(`/api/shifts/${shiftId}/cancel`, { reason }), "Shift cancelled");
    onDone(shiftId, result !== undefined);
  }

  return (
    <>
      <label>
        <span className="sr-only">Reason for cancelling {shiftId}</span>
        <select className="select" name="reason" value={reason} onChange={(event) => setChosen(event.target.value as CancelReason)}>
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
    </>
  );
}
