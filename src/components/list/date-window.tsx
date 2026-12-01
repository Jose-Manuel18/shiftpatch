"use client";

// The "Dates" picker of a list's bar (DESIGN.md section 7, "The date window"): one button that names the window, and a
// panel with quick choices, a calendar to click a range on, and From and To fields to type one. The window lives in the
// address under the list's own prefix: `{list}.dates` for a quick choice, or `{list}.from` and `{list}.to`.

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  ALL_DATES,
  MONTH_NAMES,
  WINDOW_OPTIONS,
  dateWindowHref,
  firstOf,
  isFullDate,
  localToday,
  longDate,
  monthGrid,
  monthOf,
  parseDateWindow,
  rangeError,
  rangeLabel,
  recordsQuery,
  resolveWindow,
  sameDayIn,
  shiftDays,
  shiftMonth,
  windowLabel,
  windowParts,
  windowText,
  type DateRange,
  type DateWindow,
  type DatesChoice,
  type Month,
  type WindowKind,
} from "@/lib/client/date-window";
import { CalendarIcon, CloseIcon, NextIcon, PrevIcon } from "@/components/ui/icons";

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

/**
 * Everything a list of things that happened (cancellations, credentials, emails, the audit log) needs for its date window:
 * the address state, the dates it means today, the query (with the device's time zone), and the empty state's words.
 */
export function useRecordsWindow(prefix: string) {
  const dates = useDateWindow(prefix, "records");
  const today = localToday();
  const range = resolveWindow(dates.window, today);
  const on = Boolean(range.from || range.to);
  return {
    ...dates,
    range,
    on,
    query: recordsQuery(dates.window, today),
    dated: on ? { text: windowText(range) ?? "", onShowAll: () => dates.go(ALL_DATES) } : undefined,
  };
}

type Draft = { from: string; to: string };

const DAY_NAMES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/**
 * The button in the bar, and under it the panel. A quick choice applies at once. On the calendar the first click is the
 * start and the second the end (a second click before the start swaps them); "Apply" sends the range. Escape or a click
 * outside closes the panel and changes nothing. `label` completes "Dates for {label}".
 */
export function DateWindowControl({ prefix, kind, label, window, go }: { prefix: string; kind: WindowKind; label: string; window: DateWindow; go: DateWindowUrl["go"] }) {
  const id = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [align, setAlign] = useState<"start" | "end">("start");
  const text = windowLabel(window, kind);
  const on = window.dates !== "";

  const close = useCallback((focus = true) => {
    setOpen(false);
    if (focus) trigger.current?.focus();
  }, []);

  // A click anywhere outside the picker closes it, as Escape does. Nothing is sent.
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) close(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, close]);

  // The panel opens under the button, and against its right edge when it would run off the right of the screen.
  useLayoutEffect(() => {
    if (!open || !wrap.current) return;
    const panel = wrap.current.querySelector<HTMLElement>(".date-panel");
    const button = trigger.current?.getBoundingClientRect();
    if (!panel || !button) return;
    setAlign(button.left + panel.offsetWidth > document.documentElement.clientWidth - 16 ? "end" : "start");
  }, [open]);

  function choose(next: DateWindow) {
    go(next);
    close();
  }

  return (
    <div ref={wrap} className="date-picker bar-more" data-open={open || undefined}>
      <button
        ref={trigger}
        type="button"
        className="btn date-trigger"
        data-on={on || undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        name={`${prefix}.dates`}
        onClick={() => setOpen((current) => !current)}
      >
        <CalendarIcon />
        <span className="sr-only">Dates for {label}: </span>
        <span className="date-trigger-text">{text}</span>
      </button>
      {on && (
        <button type="button" className="btn btn-icon date-clear" aria-label={`Show all dates for ${label}`} onClick={() => go(ALL_DATES)}>
          <CloseIcon />
        </button>
      )}
      {open && <DatePanel id={`${id}-panel`} prefix={prefix} kind={kind} label={label} window={window} align={align} onChoose={choose} onClose={() => close()} />}
    </div>
  );
}

function DatePanel({
  id,
  prefix,
  kind,
  label,
  window,
  align,
  onChoose,
  onClose,
}: {
  id: string;
  prefix: string;
  kind: WindowKind;
  label: string;
  window: DateWindow;
  align: "start" | "end";
  onChoose: (next: DateWindow) => void;
  onClose: () => void;
}) {
  const today = localToday();
  const shown = resolveWindow(window, today);
  const [draft, setDraft] = useState<Draft>({ from: shown.from ?? "", to: shown.to ?? "" });
  const [hover, setHover] = useState<string | undefined>();
  const [focusDay, setFocusDay] = useState(draft.from || draft.to || today);
  const [view, setView] = useState<Month>(() => monthOf(focusDay));
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const problem = rangeError(draft.from, draft.to);
  const visible = (day: string) => {
    const at = monthOf(day);
    const index = at.year * 12 + at.month;
    return index === view.year * 12 + view.month || index === view.year * 12 + view.month + 1;
  };
  // The one day that takes Tab (roving tabindex): the focused day while it is on screen, else the 1st of the first month.
  const tabDay = visible(focusDay) ? focusDay : firstOf(view);
  const typedBad = (draft.from !== "" && !isFullDate(draft.from)) || (draft.to !== "" && !isFullDate(draft.to));
  const second = shiftMonth(view, 1);

  // Open on the selected day (or today), and move focus with the arrow keys from there.
  useEffect(() => {
    if (!moved.current && grid.current) {
      grid.current.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
      return;
    }
    grid.current?.querySelector<HTMLButtonElement>(`button[data-day="${focusDay}"]`)?.focus();
  }, [focusDay]);

  function pick(day: string) {
    moved.current = true;
    setFocusDay(day);
    setDraft((current) => {
      if (!current.from || current.to || !isFullDate(current.from)) return { from: day, to: "" };
      return day < current.from ? { from: day, to: current.from } : { from: current.from, to: day };
    });
  }

  function focusOn(day: string) {
    moved.current = true;
    setFocusDay(day);
    const at = monthOf(day);
    const index = (m: Month) => m.year * 12 + m.month;
    // Keep the day on screen: two months show on a desk, so the view only moves when the day leaves both.
    if (index(at) < index(view)) setView(at);
    else if (index(at) > index(view) + 1) setView(shiftMonth(at, -1));
  }

  function onGridKey(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, () => string> = {
      ArrowLeft: () => shiftDays(focusDay, -1),
      ArrowRight: () => shiftDays(focusDay, 1),
      ArrowUp: () => shiftDays(focusDay, -7),
      ArrowDown: () => shiftDays(focusDay, 7),
      PageUp: () => sameDayIn(focusDay, shiftMonth(monthOf(focusDay), event.shiftKey ? -12 : -1)),
      PageDown: () => sameDayIn(focusDay, shiftMonth(monthOf(focusDay), event.shiftKey ? 12 : 1)),
      Home: () => shiftDays(focusDay, -((new Date(`${focusDay}T00:00:00Z`).getUTCDay() + 6) % 7)),
      End: () => shiftDays(focusDay, 6 - ((new Date(`${focusDay}T00:00:00Z`).getUTCDay() + 6) % 7)),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    focusOn(move());
  }

  function apply() {
    if (problem || typedBad) return;
    onChoose(draft.from || draft.to ? { dates: "custom", from: draft.from, to: draft.to } : ALL_DATES);
  }

  const years = useMemo(() => {
    const now = Number(today.slice(0, 4));
    const list: number[] = [];
    for (let year = Math.min(now - 5, view.year); year <= Math.max(now + 2, view.year); year++) list.push(year);
    return list;
  }, [today, view.year]);

  const preview = draft.from && !draft.to && hover && isFullDate(draft.from) ? (hover < draft.from ? { from: hover, to: draft.from } : { from: draft.from, to: hover }) : undefined;
  const range = preview ?? (isFullDate(draft.from) && isFullDate(draft.to) ? draft : undefined);
  const summary = rangeLabel({ from: isFullDate(draft.from) ? draft.from : undefined, to: isFullDate(draft.to) ? draft.to : undefined });

  return (
    <div
      id={id}
      className="date-panel"
      data-align={align}
      role="dialog"
      aria-label={`Dates for ${label}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Escape shuts the panel only, never the bar's open filters around it.
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="date-presets" role="group" aria-label="Quick choices">
        {WINDOW_OPTIONS[kind]
          .filter((option) => option.value !== "custom")
          .map((option) => (
            <button
              key={option.value || "all"}
              type="button"
              className="date-preset"
              aria-pressed={window.dates === option.value}
              onClick={() => onChoose({ dates: option.value as DatesChoice, from: "", to: "" })}
            >
              {option.label}
            </button>
          ))}
      </div>

      <div className="date-main">
        <div className="date-head">
          <button type="button" className="btn btn-icon" aria-label="Previous month" onClick={() => setView((at) => shiftMonth(at, -1))}>
            <PrevIcon />
          </button>
          <label className="sr-only" htmlFor={`${id}-month`}>
            Month
          </label>
          <select id={`${id}-month`} className="select date-month" value={view.month} onChange={(event) => setView((at) => ({ ...at, month: Number(event.target.value) }))}>
            {MONTH_NAMES.map((name, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor={`${id}-year`}>
            Year
          </label>
          <select id={`${id}-year`} className="select date-year" value={view.year} onChange={(event) => setView((at) => ({ ...at, year: Number(event.target.value) }))}>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
          <span className="date-spacer" />
          <button type="button" className="btn btn-quiet date-today" aria-label="Today on the calendar" onClick={() => focusOn(today)}>
            Today
          </button>
          <button type="button" className="btn btn-icon" aria-label="Next month" onClick={() => setView((at) => shiftMonth(at, 1))}>
            <NextIcon />
          </button>
        </div>

        <div ref={grid} className="date-months" onKeyDown={onGridKey} onPointerLeave={() => setHover(undefined)}>
          {[view, second].map((month, index) => (
            <MonthGrid
              key={`${month.year}-${month.month}`}
              month={month}
              second={index === 1}
              today={today}
              tabDay={tabDay}
              draft={draft}
              range={range}
              onPick={pick}
              onHover={setHover}
              onFocusDay={setFocusDay}
            />
          ))}
        </div>

        <div className="date-fields" role="group" aria-label={`Custom dates for ${label}`}>
          <label htmlFor={`${id}-from`}>From</label>
          <input
            id={`${id}-from`}
            className="input mono"
            type="date"
            name={`${prefix}.from`}
            value={draft.from}
            onChange={(event) => {
              const value = event.target.value;
              setDraft((current) => ({ ...current, from: value }));
              if (isFullDate(value)) setView(monthOf(value));
            }}
          />
          <label htmlFor={`${id}-to`}>To</label>
          <input
            id={`${id}-to`}
            className="input mono"
            type="date"
            name={`${prefix}.to`}
            value={draft.to}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${id}-to-error` : undefined}
            onChange={(event) => {
              const value = event.target.value;
              setDraft((current) => ({ ...current, to: value }));
            }}
          />
          {problem && (
            <span id={`${id}-to-error`} className="field-error">
              {problem}
            </span>
          )}
        </div>

        <div className="date-foot">
          <span className="date-summary" aria-live="polite">
            {summary ?? "Pick a start date, then an end date."}
          </span>
          <button type="button" className="btn btn-quiet" onClick={() => setDraft({ from: "", to: "" })}>
            Reset
          </button>
          <button type="button" className="btn btn-primary" disabled={Boolean(problem || typedBad)} onClick={apply}>
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}

function MonthGrid({
  month,
  second,
  today,
  tabDay,
  draft,
  range,
  onPick,
  onHover,
  onFocusDay,
}: {
  month: Month;
  second: boolean;
  today: string;
  tabDay: string;
  draft: Draft;
  range: DateRange | undefined;
  onPick: (day: string) => void;
  onHover: (day: string) => void;
  onFocusDay: (day: string) => void;
}) {
  const weeks = monthGrid(month);
  const inMonth = (day: string) => {
    const at = monthOf(day);
    return at.year === month.year && at.month === month.month;
  };
  return (
    <div className="date-month-grid" data-second={second || undefined}>
      <div className="date-month-name" aria-hidden="true">
        {MONTH_NAMES[month.month]} {month.year}
      </div>
      <table role="grid" aria-label={`${MONTH_NAMES[month.month]} ${month.year}`}>
        <thead>
          <tr>
            {DAY_NAMES.map((name) => (
              <th key={name} scope="col" abbr={name}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                if (!inMonth(day)) return <td key={day} className="date-out" />;
                const start = day === draft.from || day === range?.from;
                const end = day === draft.to || day === range?.to;
                const between = Boolean(range?.from && range.to && day > range.from && day < range.to);
                return (
                  <td key={day} data-between={between || undefined} data-start={start || undefined} data-end={end || undefined}>
                    <button
                      type="button"
                      className="date-day"
                      data-day={day}
                      tabIndex={day === tabDay ? 0 : -1}
                      aria-label={longDate(day)}
                      aria-pressed={start || end || between}
                      aria-current={day === today ? "date" : undefined}
                      onClick={() => onPick(day)}
                      onPointerEnter={() => onHover(day)}
                      onFocus={() => onFocusDay(day)}
                    >
                      {Number(day.slice(8))}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
