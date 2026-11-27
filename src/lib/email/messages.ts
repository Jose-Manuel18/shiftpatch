// The text of every notification (B8), as pure functions: no database, no clock. Plain text. The shift's agency, role, date and
// times are printed as stored: 24-hour, facility-local, no time zone conversion (AGENTS.md rule 5). No document contents, no file
// names and no secrets ever go in here: a credential is named by its id and its expiry date only.

import type { Shift } from "../shifts";

export type Person = { id: string; name: string; email: string };

/** One email before it is delivered. `shiftId` or `credentialId`, never both. */
export type Draft = {
  to: Person;
  kind: "shift-claimed" | "shift-cancelled" | "credential-reviewed";
  subject: string;
  body: string;
  shiftId?: string;
  credentialId?: string;
};

export type CancelReason = "no-show" | "advance";

const REASON_LINE: Record<CancelReason, string> = {
  "no-show": "Reason: no-show (the nurse did not come to the shift)",
  advance: "Reason: advance (cancelled ahead of time)",
};

/** A name or a role is typed by a person: a subject is one line, so line breaks become spaces. */
const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, " ").trim();

/** An end time at or before the start time is the next day: a night shift, or 24 hours when they are equal (AGENTS.md rule 20). */
const endsNextDay = (shift: Pick<Shift, "startTime" | "endTime">) => shift.endTime <= shift.startTime;

const shiftLines = (shift: Shift) =>
  [
    `Agency: ${shift.agencyName}`,
    `Role: ${shift.role}`,
    `Date: ${shift.date}`,
    `Time: ${shift.startTime} to ${shift.endTime}${endsNextDay(shift) ? " (ends the next day)" : ""}`,
    `Shift: ${shift.id}`,
  ].join("\n");

const letter = (to: Person, ...paragraphs: string[]) => [`Hello ${to.name},`, ...paragraphs].join("\n\n") + "\n";

/** A nurse claimed a shift: tell the nurse and the agency that owns it. */
export function claimedDrafts(shift: Shift, nurse: Person, agency: Person): Draft[] {
  const role = oneLine(shift.role);
  return [
    {
      to: nurse,
      kind: "shift-claimed",
      shiftId: shift.id,
      subject: oneLine(`You're booked: ${role} shift with ${shift.agencyName} on ${shift.date}`),
      body: letter(
        nurse,
        "You're booked for this shift.",
        shiftLines(shift),
        "Open ShiftPatch to see it under your shifts. If you can no longer work it, cancel it there as early as you can.",
      ),
    },
    {
      to: agency,
      kind: "shift-claimed",
      shiftId: shift.id,
      subject: oneLine(`${nurse.name} claimed your ${role} shift on ${shift.date}`),
      body: letter(agency, `${nurse.name} claimed your shift.`, shiftLines(shift)),
    },
  ];
}

/**
 * A claimed shift was cancelled and is open again: tell the nurse who lost it and the agency that owns it, except whoever
 * cancelled it (they already saw the banner).
 */
export function cancelledDrafts(shift: Shift, reason: CancelReason, nurse: Person, agency: Person, cancelledBy: string): Draft[] {
  const role = oneLine(shift.role);
  const reasonLine = REASON_LINE[reason];
  const drafts: Draft[] = [
    {
      to: nurse,
      kind: "shift-cancelled",
      shiftId: shift.id,
      subject: oneLine(`Cancelled: your ${role} shift with ${shift.agencyName} on ${shift.date}`),
      body: letter(nurse, "Your shift was cancelled. It is open again for other nurses.", shiftLines(shift), reasonLine),
    },
    {
      to: agency,
      kind: "shift-cancelled",
      shiftId: shift.id,
      subject: oneLine(`Cancelled: ${nurse.name}'s ${role} shift on ${shift.date} is open again`),
      body: letter(agency, `${nurse.name}'s shift was cancelled. The shift is open again for other nurses.`, shiftLines(shift), reasonLine),
    },
  ];
  return drafts.filter((draft) => draft.to.id !== cancelledBy);
}

/** The admin approved or rejected a nurse's credential: tell the nurse. */
export function reviewedDraft(credential: { id: string; expiresOn: string }, decision: "approved" | "rejected", nurse: Person): Draft {
  const outcome =
    decision === "approved"
      ? `Your credential (${credential.id}), valid through ${credential.expiresOn}, was approved. It lets you claim shifts dated through that day.`
      : `Your credential (${credential.id}), valid through ${credential.expiresOn}, was rejected. Upload a new document with its expiry date on your page, and it will be reviewed again.`;
  return {
    to: nurse,
    kind: "credential-reviewed",
    credentialId: credential.id,
    subject: `Your credential was ${decision}`,
    body: letter(nurse, outcome),
  };
}
