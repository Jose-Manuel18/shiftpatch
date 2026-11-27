// The "Post a shift" form: what is checked when a field is left, what is sent, and what the form remembers.
// The server still has the last word, and its words go in the banner. The client checks only the shape of each field.
// It does NOT check that the date is in the future or that the end is after the start (AGENTS.md rules 19, 20) or which
// role names exist (rule 40).

import { isDate, isTime } from "./shift-time";

export type PostShiftValues = { role: string; date: string; startTime: string; endTime: string };
export type PostShiftField = keyof PostShiftValues;
export type PostShiftErrors = Partial<Record<PostShiftField, string>>;

export const POST_SHIFT_FIELDS: readonly PostShiftField[] = ["role", "date", "startTime", "endTime"];

/** Roles the field suggests. Any short name is allowed. */
export const ROLE_SUGGESTIONS = ["RN", "LPN", "CNA"] as const;

/** A fresh form: the usual day shift, and no date, so a week of the same shift is quick to post. */
export const emptyPostShift: PostShiftValues = { role: "RN", date: "", startTime: "07:00", endTime: "19:00" };

export function fieldError(field: PostShiftField, value: string): string | undefined {
  switch (field) {
    case "role":
      return value.trim() === "" ? "Enter a role, like RN." : undefined;
    case "date":
      return isDate(value) ? undefined : "Pick a date.";
    case "startTime":
    case "endTime":
      return isTime(value.trim()) ? undefined : "Use 24-hour time, like 07:00.";
  }
}

export function validatePostShift(values: PostShiftValues): PostShiftErrors {
  const errors: PostShiftErrors = {};
  for (const field of POST_SHIFT_FIELDS) {
    const message = fieldError(field, values[field]);
    if (message) errors[field] = message;
  }
  return errors;
}

/** The body of `POST /api/shifts`. The agency is never sent: it comes from the session (AGENTS.md rule 11). */
export const toPostPayload = (values: PostShiftValues): PostShiftValues => ({
  role: values.role.trim(),
  date: values.date,
  startTime: values.startTime.trim(),
  endTime: values.endTime.trim(),
});

/** What the form holds the next time it opens: the role and the two times stay, the date is empty. */
export const rememberPost = (values: PostShiftValues): PostShiftValues => ({ ...toPostPayload(values), date: "" });
