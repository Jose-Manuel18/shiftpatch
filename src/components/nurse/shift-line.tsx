"use client";

import type { ReactNode } from "react";
import type { Shift } from "@/lib/client/types";
import { SortHeader } from "@/components/list/sort-header";
import { ShiftId, ShiftWhen } from "@/components/shifts/shift-cells";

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
      <ShiftWhen date={shift.date} startTime={shift.startTime} endTime={shift.endTime} />
      <div className="what">
        <span className="role">{shift.role}</span>
        <span className="agency">{shift.agencyName}</span>
        <ShiftId id={shift.id} />
      </div>
      <div className="act">{children}</div>
    </li>
  );
}
