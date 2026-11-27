"use client";

// The two actions of a shift, wired to the page they sit on: after either one, every list on the page asks again and the row
// that changed holds the marker (`usePageSync`). The nurse's page, the agency's and the shift's own page all use these.

import { api } from "@/lib/client/api";
import { refusalStatus, track } from "@/lib/client/analytics";
import { NURSE_CANCEL_REASON } from "@/lib/client/nurse";
import type { CancelReason, Shift } from "@/lib/client/types";
import { useAction } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { usePageSync } from "@/components/list/sync";
import { useNow } from "@/components/list/use-now";
import { CancelPair } from "./cancel-pair";

/**
 * One click, then the truth (AGENTS.md rule 32). Never disabled: it does not guess what the server will say. The old banner
 * goes, the button turns busy, then the banner shows "Shift claimed" or the server's exact words, and every list asks again.
 */
export function ClaimButton({ shift }: { shift: Shift }) {
  const { run, busy } = useAction();
  const { mark, refreshAll } = usePageSync();

  async function claim() {
    const claimed = await run(async () => {
      try {
        const result = await api.post<Shift>(`/api/shifts/${shift.id}/claim`);
        track.shiftClaimed();
        return result;
      } catch (error) {
        const status = refusalStatus(error);
        if (status !== undefined) track.claimRefused(status);
        throw error;
      }
    }, "Shift claimed");
    if (claimed) mark(shift.id);
    // A refusal refreshes too, so the row shows the truth (the shift may be gone).
    refreshAll();
  }

  return (
    <Button variant="primary" busy={busy} data-testid="shift-claim-button" aria-label={`Claim ${shift.id}`} onClick={claim}>
      Claim
    </Button>
  );
}

/**
 * The cancel pair for a shift, on any page. `preset` is the nurse's `advance`; for an agency and the admin the reason follows
 * the shift's start (DESIGN.md "The cancel pair").
 */
export function SyncedCancelPair({ shift, preset }: { shift: Shift; preset?: CancelReason }) {
  const { mark, refreshAll } = usePageSync();
  const now = useNow();
  return (
    <CancelPair
      shiftId={shift.id}
      date={shift.date}
      startTime={shift.startTime}
      now={now}
      preset={preset}
      onDone={(id, cancelled) => {
        if (cancelled) mark(id);
        refreshAll();
      }}
    />
  );
}

/** A nurse who gives a shift back is giving advance notice: the reason starts on `advance`. */
export function NurseCancelPair({ shift }: { shift: Shift }) {
  return <SyncedCancelPair shift={shift} preset={NURSE_CANCEL_REASON} />;
}
