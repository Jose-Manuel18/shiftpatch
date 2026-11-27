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

export type CancelReason = "no-show" | "advance";

export type Cancellation = {
  id: number | string;
  shiftId: string;
  reason: CancelReason;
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

export type CredentialStatus = "pending" | "approved" | "rejected";

/** One row of `GET /api/credentials`. The file bytes never come in JSON. */
export type Credential = {
  id: string;
  nurseId: string;
  nurseName: string;
  /** `YYYY-MM-DD`, counted through that day. */
  expiresOn: string;
  status: CredentialStatus;
  /** `null` for a seed credential. */
  fileName: string | null;
  hasFile: boolean;
  /** ISO instant. */
  createdAt: string;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
};
