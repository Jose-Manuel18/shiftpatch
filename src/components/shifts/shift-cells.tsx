import Link from "next/link";
import { recordHref } from "@/lib/client/links";
import { formatShiftLength, shiftSpan, weekday } from "@/lib/client/shift-time";

/** The small `+1` after an end time: the shift ends the next day. Said in words for a screen reader, which reads no `title`. */
export function NextDay() {
  return (
    <span className="plus" title="Ends the next day">
      +1<span className="sr-only"> (ends the next day)</span>
    </span>
  );
}

/**
 * The "when" half of a shift line (DESIGN.md "The shift list"): weekday and date, then the times and the length. A shift
 * that ends the next day shows a small `+1` after its end time. Dates and times print as the server sends them.
 */
export function ShiftWhen({ date, startTime, endTime }: { date: string; startTime: string; endTime: string }) {
  const { minutes, endsNextDay } = shiftSpan(startTime, endTime);
  return (
    <div className="when">
      <span className="date">
        <span className="dow">{weekday(date)} </span>
        {date}
      </span>
      <span className="time">
        {startTime} – {endTime}
        {endsNextDay && (
          <NextDay />
        )}
        <span className="dur">{formatShiftLength(minutes)}</span>
      </span>
    </div>
  );
}

/** A shift's id in the mono cut, a link to the shift's own page. Every role may open a shift. */
export function ShiftId({ id }: { id: string }) {
  return (
    <Link className="id" href={recordHref("shift", id)}>
      {id}
    </Link>
  );
}
