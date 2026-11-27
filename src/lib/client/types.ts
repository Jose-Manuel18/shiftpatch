// The shapes the API sends, as the screens read them. Written out here (not imported from `src/lib/`) because those files
// reach the database, which the browser must never load.

/** The spec's one shift shape (AGENTS.md rule 8). `claimedBy` is `null` when open. */
export type Shift = {
  id: string;
  agencyId: string;
  agencyName: string;
  role: string;
  date: string;
  startTime: string;
  endTime: string;
  status: "open" | "filled";
  claimedBy: string | null;
};

export type Cancellation = {
  id: number | string;
  shiftId: string;
  reason: "no-show" | "advance";
  previousNurseId: string;
  cancelledBy: string;
  createdAt: string;
};

export type Timesheet = {
  shiftId: string;
  date: string;
  startTime: string;
  endTime: string;
  hours: number;
  role: string;
  nurseId: string;
  nurseName: string;
  agencyId: string;
  agencyName: string;
};

export type ShiftCounts = { open: number; filled: number; cancelled: number };
