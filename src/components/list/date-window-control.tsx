"use client";

// The "Dates" select in a list's bar (DESIGN.md section 7, "The date window"). A native select, "All dates" first. "Custom
// range" shows two native date fields, From and To, right after it. Either can stay empty. A From after the To is a field
// error and nothing is sent.

import { useState, type ReactNode } from "react";
import { PRESET_LABELS, rangeError, type Preset, type WindowState } from "@/lib/client/date-window";
import { Field } from "@/components/ui/field";
import type { DateWindow } from "./use-date-window";

const CUSTOM = "custom";

const valueOf = (state: WindowState): string => (state.mode === "preset" ? state.preset : state.mode === "custom" ? CUSTOM : "");

type Props = {
  /** The hidden label's subject: "Dates for open shifts". */
  subject: string;
  presets: readonly Preset[];
  window: DateWindow;
  /** Sits between the select and the From and To fields. The phone-only sort select goes here, so the two selects share a row. */
  after?: ReactNode;
};

export function DateWindowControl({ subject, presets, window, after }: Props) {
  const { state, go } = window;
  // Choosing "Custom range" with nothing typed has no address of its own, so the fields stay open on their own say-so.
  const [chosenCustom, setChosenCustom] = useState(false);
  const showFields = state.mode === "custom" || chosenCustom;

  // The address is the truth. When it changes from outside (Back, a new tab), show what it says.
  const urlFrom = state.mode === "custom" ? state.from : "";
  const urlTo = state.mode === "custom" ? state.to : "";
  const [seen, setSeen] = useState({ from: urlFrom, to: urlTo });
  const [from, setFrom] = useState(urlFrom);
  const [to, setTo] = useState(urlTo);
  if (seen.from !== urlFrom || seen.to !== urlTo) {
    setSeen({ from: urlFrom, to: urlTo });
    setFrom(urlFrom);
    setTo(urlTo);
  }
  const error = rangeError(from, to);

  function choose(value: string) {
    if (value === CUSTOM) {
      setChosenCustom(true);
      // Keep any range already typed. The dates stay empty until a full date is in a field.
      go({ mode: "custom", from, to }, { replace: true });
      return;
    }
    setChosenCustom(false);
    setFrom("");
    setTo("");
    go(value === "" ? { mode: "all" } : { mode: "preset", preset: value as Preset });
  }

  function edit(next: { from: string; to: string }) {
    setFrom(next.from);
    setTo(next.to);
    // An empty field is an open end. A From after the To is never sent.
    if (rangeError(next.from, next.to)) return;
    go(next.from === "" && next.to === "" ? { mode: "all" } : { mode: "custom", from: next.from, to: next.to }, { replace: true });
  }

  return (
    <>
      <label>
        <span className="sr-only">{subject}</span>
        <select className="select" name="dates" value={showFields ? CUSTOM : valueOf(state)} onChange={(event) => choose(event.target.value)}>
          <option value="">All dates</option>
          {presets.map((preset) => (
            <option key={preset} value={preset}>
              {PRESET_LABELS[preset]}
            </option>
          ))}
          <option value={CUSTOM}>Custom range</option>
        </select>
      </label>
      {after}
      {showFields && (
        <span className="range">
          <Field label="From" type="date" name="from" value={from} onChange={(event) => edit({ from: event.target.value, to })} />
          <Field label="To" type="date" name="to" value={to} error={error} onChange={(event) => edit({ from, to: event.target.value })} />
        </span>
      )}
    </>
  );
}
