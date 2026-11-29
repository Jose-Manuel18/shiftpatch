"use client";

import type { ReactNode } from "react";
import type { Shift } from "@/lib/client/types";
import { ShiftId, ShiftWhen } from "@/components/shifts/shift-cells";

/**
 * One shift, read the way a person says it (DESIGN.md "The shift list"): when on the first line (weekday and date, start and
 * end with `+1` when it ends the next day, and the length), what on the second (role, agency, the shift id as a link), and
 * the action beside them. It is two lines at every width, so the eye never crosses the page to find the button. Where the
 * action does not fit beside the words (a cancel pair in a narrow column or on a phone) it drops under them. The server's
 * values are printed as they came.
 */
export function ShiftLine({ shift, testId, marked, children }: { shift: Shift; testId?: string; marked?: boolean; children: ReactNode }) {
  return (
    <li data-testid={testId} className={marked ? "is-new" : undefined}>
      <div className="info">
        <ShiftWhen date={shift.date} startTime={shift.startTime} endTime={shift.endTime} />
        <div className="what">
          <span className="role">{shift.role}</span>
          <span className="agency">{shift.agencyName}</span>
          <ShiftId id={shift.id} />
        </div>
      </div>
      <div className="act">{children}</div>
    </li>
  );
}
