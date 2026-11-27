// What the nurse's page knows about its rows: the shapes the API sends, how a shift line is printed, the one line that says
// where the nurse's credential stands, and the credential form's rules (what may be sent, and when it sends by itself).
// No React in this file, so the rules are tested alone. DESIGN.md section 7, "Nurse (`/nurse`)".

import { isFullDate } from "./date-window";

/** The spec's shift shape. */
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

export type CredentialStatus = "pending" | "approved" | "rejected";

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
  reviewedBy: string | null;
  reviewedAt: string | null;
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

export type CancelReason = "no-show" | "advance";
export const CANCEL_REASONS: readonly CancelReason[] = ["no-show", "advance"];
/** A nurse who gives a shift back is giving advance notice (DESIGN.md "The cancel pair"). */
export const NURSE_CANCEL_REASON: CancelReason = "advance";

// ---------- How a shift line is printed ----------

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** `Sat` for `2026-10-03`. Worked out from the date alone, so no time zone can move it. */
export function weekday(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Equal times and an end before the start both mean the next day (AGENTS.md rule 20). */
export const endsNextDay = (startTime: string, endTime: string) => minutes(endTime) <= minutes(startTime);

/** Length in minutes. A shift that ends the next day wraps past midnight, and 08:00 to 08:00 is 24 hours. */
export function lengthMinutes(startTime: string, endTime: string): number {
  const span = minutes(endTime) - minutes(startTime);
  return span > 0 ? span : span + 24 * 60;
}

/** `12 h`, `7.5 h`, `24 h`. The whole hours, then a decimal only when the length has one. */
export function formatLength(startTime: string, endTime: string): string {
  const total = lengthMinutes(startTime, endTime);
  const hours = total / 60;
  return `${Number.isInteger(hours) ? hours : Number(hours.toFixed(2))} h`;
}

/** `12.00`, as a timesheet prints hours. */
export const formatHours = (hours: number) => hours.toFixed(2);

const pad = (n: number) => String(n).padStart(2, "0");

/** `2026-11-26 09:00`, the viewer's own clock. An instant that cannot be read is printed as it came. */
export function formatInstant(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// ---------- Where the credential stands ----------

export type Standing =
  | { kind: "approved"; through: string }
  | { kind: "expired"; on: string }
  | { kind: "none"; pending: boolean };

/**
 * The line under the nurse's name. The server judges a claim on the day of the shift, with any approved credential that
 * counts through that day (AGENTS.md rule 43), so what matters is the latest expiry among the approved ones. This is
 * information only: it never disables a claim button.
 */
export function standingOf(credentials: Pick<Credential, "status" | "expiresOn">[], today: string): Standing {
  const approved = credentials.filter((credential) => credential.status === "approved").map((credential) => credential.expiresOn);
  if (approved.length === 0) return { kind: "none", pending: credentials.some((credential) => credential.status === "pending") };
  const latest = approved.reduce((a, b) => (a >= b ? a : b));
  return latest < today ? { kind: "expired", on: latest } : { kind: "approved", through: latest };
}

// ---------- The credential form ----------

/** AGENTS.md rule 31. The server checks again, and its words win. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const FILE_ERROR = "File must be a PDF, JPG or PNG under 4 MB";

const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
const ALLOWED_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png"] as const;

export type PickedFile = { name: string; size: number; type: string };

/**
 * Checked in the browser before anything is sent, so a 9 MB scan never travels (Vercel refuses a request over 4.5 MB
 * before our code runs). The type is judged by the declared type or the extension. The server judges the real bytes.
 */
export function fileProblem(file: PickedFile): string | undefined {
  if (file.size === 0 || file.size > MAX_FILE_BYTES) return FILE_ERROR;
  const name = file.name.toLowerCase();
  const typeOk = ALLOWED_TYPES.some((type) => type === file.type) || (file.type === "" && ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext)));
  return typeOk ? undefined : FILE_ERROR;
}

/** The date field of the credential form: a full date, year of four digits, 1000 or later. */
export const isUploadDate = isFullDate;

/** What identifies "this file with this date", so the same pair is never sent twice by itself. */
export function uploadKey(file: { name: string; size: number; lastModified: number }, date: string): string {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}\u0000${date}`;
}

/** How long the form waits after the last change to either field before it uploads by itself. */
export const AUTO_UPLOAD_MS = 600;

export type AutoUploadInput = {
  file: { name: string; size: number; lastModified: number } | undefined;
  date: string;
  /** The key of the last pair that was sent, by any way. Cleared when the fields clear after a success. */
  lastSentKey: string | undefined;
  /** A request is running. Nothing starts a second one. */
  busy: boolean;
};

/**
 * Whether the 600 ms wait may end in an upload (DESIGN.md "It uploads two ways"). A file and a full date are both set, no
 * request is running, and this pair was not already sent. A refused pair is not retried in a loop: the person changes a
 * field, or presses the button, which always sends.
 */
export function shouldAutoUpload(input: AutoUploadInput): boolean {
  if (input.busy || !input.file) return false;
  if (!isUploadDate(input.date)) return false;
  return uploadKey(input.file, input.date) !== input.lastSentKey;
}

/** What the hint line says: the rule, or which file is going up. */
export const UPLOAD_HINT = "PDF, JPG or PNG, 4 MB at most. It uploads as soon as a file and an expiry date are both set.";
export const uploadingHint = (fileName: string) => `Uploading ${fileName}`;
