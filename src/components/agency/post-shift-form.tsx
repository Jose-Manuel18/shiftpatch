"use client";

// "Post a shift" (DESIGN.md "Agency"): the form opens in place, under the bar, on the same surface. It is not a dialog.
// Fields are checked when the person leaves them, never on each key. The server still has the last word: when it refuses,
// its exact words go in the banner and the form stays open with what was typed. Escape and "Close" close it.

import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { track } from "@/lib/client/analytics";
import {
  fieldError,
  POST_SHIFT_FIELDS,
  ROLE_SUGGESTIONS,
  toPostPayload,
  validatePostShift,
  type PostShiftErrors,
  type PostShiftField,
  type PostShiftValues,
} from "@/lib/client/post-shift";
import { describeShift } from "@/lib/client/shift-time";
import type { Shift } from "@/lib/client/types";
import { useAction } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

type Props = {
  /** What the form held when it last posted: the role and the two times, with no date. */
  initial: PostShiftValues;
  /** Closed by "Close" or Escape. The opener takes focus back. */
  onClose: () => void;
  /** The shift was posted. `values` are what to remember for next time. */
  onPosted: (shift: Shift, values: PostShiftValues) => void;
};

export function PostShiftForm({ initial, onClose, onPosted }: Props) {
  const [values, setValues] = useState<PostShiftValues>(initial);
  const [errors, setErrors] = useState<PostShiftErrors>({});
  const { run, busy } = useAction();
  const roleList = useId();
  const refs = useRef<Record<PostShiftField, HTMLInputElement | null>>({ role: null, date: null, startTime: null, endTime: null });

  // Focus lands on Role when the form opens.
  useEffect(() => {
    refs.current.role?.focus();
  }, []);

  // Escape closes the form wherever focus is, unless something else (a native date picker) already took it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (field: PostShiftField, value: string) => setValues((current) => ({ ...current, [field]: value }));
  const checkOnLeave = (field: PostShiftField) => () => setErrors((current) => ({ ...current, [field]: fieldError(field, values[field]) }));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validatePostShift(values);
    setErrors(found);
    const first = POST_SHIFT_FIELDS.find((field) => found[field]);
    if (first) {
      refs.current[first]?.focus();
      return;
    }
    const shift = await run(async () => {
      const { data } = await api.post<Shift>("/api/shifts", toPostPayload(values));
      track.shiftPosted();
      return data;
    }, "Shift posted");
    if (shift) onPosted(shift, values);
  }

  const reading = describeShift(values.startTime.trim(), values.endTime.trim());

  return (
    <form className="panel" id="post-shift" aria-label="Post a shift" noValidate onSubmit={submit}>
      <div className="fields">
        <Field
          label="Role"
          name="role"
          ref={(node) => {
            refs.current.role = node;
          }}
          value={values.role}
          list={roleList}
          autoComplete="off"
          required
          error={errors.role}
          onChange={(event) => set("role", event.target.value)}
          onBlur={checkOnLeave("role")}
        />
        <Field
          label="Date"
          name="date"
          type="date"
          ref={(node) => {
            refs.current.date = node;
          }}
          value={values.date}
          required
          error={errors.date}
          onChange={(event) => set("date", event.target.value)}
          onBlur={checkOnLeave("date")}
        />
        <Field
          label="Start time"
          name="startTime"
          mono
          ref={(node) => {
            refs.current.startTime = node;
          }}
          value={values.startTime}
          inputMode="numeric"
          pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
          placeholder="07:00"
          maxLength={5}
          autoComplete="off"
          required
          error={errors.startTime}
          onChange={(event) => set("startTime", event.target.value)}
          onBlur={checkOnLeave("startTime")}
        />
        <Field
          label="End time"
          name="endTime"
          mono
          ref={(node) => {
            refs.current.endTime = node;
          }}
          value={values.endTime}
          inputMode="numeric"
          pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
          placeholder="19:00"
          maxLength={5}
          autoComplete="off"
          required
          error={errors.endTime}
          onChange={(event) => set("endTime", event.target.value)}
          onBlur={checkOnLeave("endTime")}
        />
      </div>
      <datalist id={roleList}>
        {ROLE_SUGGESTIONS.map((role) => (
          <option key={role} value={role} />
        ))}
      </datalist>
      <div className="after">
        <Button type="submit" variant="primary" busy={busy} data-testid="agency-post-shift-submit-button">
          Post shift
        </Button>
        <Button variant="quiet" onClick={onClose}>
          Close
        </Button>
        <p className="field-hint">24-hour times.{reading && ` ${reading}.`}</p>
      </div>
    </form>
  );
}
