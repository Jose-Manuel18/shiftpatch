// What the nurse's page knows: the one line that says where the nurse's credential stands, and the credential form's rules
// (what may be sent, and when it sends by itself). The shapes are in `types.ts`, the time formatting in `shift-time.ts`.
// No React in this file, so the rules are tested alone. DESIGN.md section 7, "Nurse (`/nurse`)".

import { isFullDate } from "./date-window";
import type { CancelReason, Credential } from "./types";

/** A nurse who gives a shift back is giving advance notice (DESIGN.md "The cancel pair"). */
export const NURSE_CANCEL_REASON: CancelReason = "advance";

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
export function standingOf(credentials: Pick<Credential, "status" | "expiresOn">[], today: string, pendingKnown?: boolean): Standing {
  const approved = credentials.filter((credential) => credential.status === "approved").map((credential) => credential.expiresOn);
  // F20: the standing line asks for the latest approved credential only, so whether one waits for review comes from its count.
  const pending = pendingKnown ?? credentials.some((credential) => credential.status === "pending");
  if (approved.length === 0) return { kind: "none", pending };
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
