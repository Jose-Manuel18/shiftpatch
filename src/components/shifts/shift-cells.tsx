import { formatLength, shiftSpan, weekday } from "@/lib/client/shift-time";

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
          <span className="plus" title="Ends the next day">
            +1
          </span>
        )}
        <span className="dur">{formatLength(minutes)}</span>
      </span>
    </div>
  );
}

/**
 * A shift's id in the mono cut. It becomes a link to the shift's own page with the record pages (task F5), and this is the
 * one place to change when it does.
 */
export function ShiftId({ id }: { id: string }) {
  return <span className="id">{id}</span>;
}
