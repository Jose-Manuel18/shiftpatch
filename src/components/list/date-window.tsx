"use client";

// The "Dates" select of a shift list or a timesheet bar, and the two date fields of "Custom range" (DESIGN.md section 7,
// "The date window"). The window lives in the address under the list's own prefix: `{list}.dates`, or `{list}.from` and `{list}.to`.

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useId, useMemo, useState } from "react";
import {
  WINDOW_OPTIONS,
  dateWindowHref,
  fieldAction,
  parseDateWindow,
  rangeError,
  windowParts,
  type DateRange,
  type DateWindow,
  type DatesChoice,
  type WindowKind,
} from "@/lib/client/date-window";

export type DateWindowUrl = {
  window: DateWindow;
  /** The address for a window, for "Show all dates" style links. */
  href: (next: DateWindow) => string;
  go: (next: DateWindow, options?: { replace?: boolean }) => void;
};

/** A list's date window, read from and written to the address. Needs a `<Suspense>` above it, like `useListUrl`. */
export function useDateWindow(prefix: string, kind: WindowKind): DateWindowUrl {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const window = useMemo(() => parseDateWindow(params, prefix, kind), [params, prefix, kind]);
  const href = useCallback((next: DateWindow) => dateWindowHref(pathname, params, prefix, next), [pathname, params, prefix]);
  const go = useCallback(
    (next: DateWindow, options?: { replace?: boolean }) => {
      const target = href(next);
      if (options?.replace) router.replace(target, { scroll: false });
      else router.push(target, { scroll: false });
    },
    [href, router],
  );
  return { window, href, go };
}

/** The select, and after it the From and To fields when "Custom range" is chosen. `label` completes "Dates for {label}". */
export function DateWindowControl({ prefix, kind, label, window, go }: { prefix: string; kind: WindowKind; label: string; window: DateWindow; go: DateWindowUrl["go"] }) {
  return (
    <>
      <label className="bar-more">
        <span className="sr-only">Dates for {label}</span>
        <select
          className="select"
          name={`${prefix}.dates`}
          value={window.dates}
          onChange={(event) => go({ dates: event.target.value as DatesChoice, from: "", to: "" })}
        >
          {WINDOW_OPTIONS[kind].map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {window.dates === "custom" && <CustomRange prefix={prefix} label={label} window={window} go={go} />}
    </>
  );
}

function CustomRange({ prefix, label, window, go }: { prefix: string; label: string; window: DateWindow; go: DateWindowUrl["go"] }) {
  const id = useId();
  const [from, setFrom] = useState(window.from);
  const [to, setTo] = useState(window.to);
  const [seen, setSeen] = useState(window);
  const [problem, setProblem] = useState<string | undefined>();

  // The address changed from outside (Back, a saved link): show what it says. A value we pushed ourselves is already shown.
  if (window.from !== seen.from || window.to !== seen.to) {
    setSeen(window);
    if (window.from !== from && fieldAction(from) !== "wait") setFrom(window.from);
    if (window.to !== to && fieldAction(to) !== "wait") setTo(window.to);
    setProblem(rangeError(window.from, window.to));
  }

  /** A change in either field. Half a date waits. A full date or an emptied field asks again. A backwards range sends nothing. */
  function change(next: { from: string; to: string }, changed: "from" | "to") {
    const action = fieldAction(next[changed]);
    if (action === "wait") return;
    const error = rangeError(next.from, next.to);
    setProblem(error);
    if (error) return;
    const own = (value: string) => (fieldAction(value) === "set" ? value : "");
    go({ dates: "custom", from: own(next.from), to: own(next.to) }, { replace: true });
  }

  return (
    <span className="range bar-more" role="group" aria-label={`Custom dates for ${label}`}>
      <label htmlFor={`${id}-from`}>From</label>
      <input
        id={`${id}-from`}
        className="input mono"
        type="date"
        name={`${prefix}.from`}
        value={from}
        onChange={(event) => {
          setFrom(event.target.value);
          change({ from: event.target.value, to }, "from");
        }}
      />
      <label htmlFor={`${id}-to`}>To</label>
      <input
        id={`${id}-to`}
        className="input mono"
        type="date"
        name={`${prefix}.to`}
        value={to}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-to-error` : undefined}
        onChange={(event) => {
          setTo(event.target.value);
          change({ from, to: event.target.value }, "to");
        }}
      />
      {problem && (
        <span id={`${id}-to-error`} className="field-error">
          {problem}
        </span>
      )}
    </span>
  );
}

/** ", dated 2026-11-23 to 2026-11-29" for the end of the count, each date in the mono cut. Nothing when no window is on. */
export function WindowCount({ range }: { range: DateRange }) {
  const parts = windowParts(range);
  if (!parts) return null;
  return (
    <>
      ,{" "}
      {parts.map((part, index) => (typeof part === "string" ? part : <b key={index}>{part.date}</b>))}
    </>
  );
}
