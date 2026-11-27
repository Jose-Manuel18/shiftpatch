"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { api } from "@/lib/client/api";
import { CANCEL_REASONS, NURSE_CANCEL_REASON, endsNextDay, formatLength, weekday, type CancelReason, type Shift } from "@/lib/client/nurse";
import { useAction } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { SortHeader } from "@/components/list/sort-header";
import { useNurseSync } from "./sync";

/** The heading row of a shift list on a desk: weekday and date, time, role, agency, shift, then the action's column. */
export function ShiftsHead({ sort, onSort }: { sort: string; onSort: (sort: string) => void }) {
  return (
    <div className="shifts-head">
      <SortHeader as="span" field="date" label="Date" current={sort} onSort={onSort} />
      <span>Time</span>
      <SortHeader as="span" field="role" label="Role" current={sort} onSort={onSort} />
      <SortHeader as="span" field="agencyName" label="Agency" current={sort} onSort={onSort} />
      <span>Shift</span>
      <span />
    </div>
  );
}

/**
 * One shift as one line, in timetable order (DESIGN.md "The shift list"): weekday and date, start and end (`+1` when it ends
 * the next day) and length, role, agency, the shift id as a link, and the action at the right end. The server's values are
 * printed as they came.
 */
export function ShiftLine({ shift, testId, marked, children }: { shift: Shift; testId?: string; marked?: boolean; children: ReactNode }) {
  return (
    <li data-testid={testId} className={marked ? "is-new" : undefined}>
      <div className="when">
        <span className="date">
          <span className="dow">{weekday(shift.date)}</span>
          {shift.date}
        </span>
        <span className="time">
          {shift.startTime} – {shift.endTime}
          {endsNextDay(shift.startTime, shift.endTime) && (
            <span className="plus" title="Ends the next day">
              +1
            </span>
          )}
          <span className="dur">{formatLength(shift.startTime, shift.endTime)}</span>
        </span>
      </div>
      <div className="what">
        <span className="role">{shift.role}</span>
        <span className="agency">{shift.agencyName}</span>
        <Link className="id" href={`/shifts/${shift.id}`}>
          {shift.id}
        </Link>
      </div>
      <div className="act">{children}</div>
    </li>
  );
}

/**
 * One click, then the truth (AGENTS.md rule 32). Never disabled: it does not guess what the server will say. The old banner
 * goes, the button turns busy, then the banner shows "Shift claimed" or the server's exact words, and both lists ask again.
 */
export function ClaimButton({ shift }: { shift: Shift }) {
  const { run, busy } = useAction();
  const { markChanged, refreshAll } = useNurseSync();

  async function claim() {
    const claimed = await run(() => api.post<Shift>(`/api/shifts/${shift.id}/claim`), "Shift claimed");
    if (claimed) markChanged(shift.id);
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
 * The cancel pair (DESIGN.md "The cancel pair"): a reason already chosen, and the button that cancels with it in one click.
 * For a nurse the reason is `advance`. They can still pick `no-show`: the API allows either (AGENTS.md rule 29).
 */
export function CancelPair({ shift }: { shift: Shift }) {
  const [reason, setReason] = useState<CancelReason>(NURSE_CANCEL_REASON);
  const { run, busy } = useAction();
  const { markChanged, refreshAll } = useNurseSync();

  async function cancel() {
    const cancelled = await run(() => api.post(`/api/shifts/${shift.id}/cancel`, { reason }), "Shift cancelled");
    if (cancelled) markChanged(shift.id);
    refreshAll();
  }

  return (
    <>
      <label>
        <span className="sr-only">Reason for cancelling {shift.id}</span>
        <select className="select" name="reason" value={reason} onChange={(event) => setReason(event.target.value as CancelReason)}>
          {CANCEL_REASONS.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <Button variant="danger" busy={busy} data-testid="shift-cancel-button" aria-label={`Cancel ${shift.id}`} onClick={cancel}>
        Cancel shift
      </Button>
    </>
  );
}
