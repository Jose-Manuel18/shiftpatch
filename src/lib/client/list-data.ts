// What a list is showing while it loads, refreshes and fails (DESIGN.md section 7, "States of every list"), and when it
// asks the server again. No React in this file, so the rules are tested alone.

export type ListData<Row> = {
  /** `loading` is the first load only: skeleton rows. After that the old rows stay while new ones arrive. */
  phase: "loading" | "ready" | "failed";
  rows: Row[];
  /** `X-Total-Count`. */
  total: number;
  /** A request is running and old rows are on screen: dim them, never jump. */
  refreshing: boolean;
  /** The server's message when the last request failed. */
  error?: string;
  /** The HTTP status of that failure (a record page tells "not found" from "the server is down"). 0 when no answer came. */
  errorStatus?: number;
  /** Whether any request has ever succeeded. A failure before that shows the failed state, after it a note over the old rows. */
  hasLoaded: boolean;
  /** When the rows were last fetched, as a time stamp. */
  updatedAt?: number;
  /** F20: the filter's numbers, from the same answer as the rows (`includeCounts=1`). */
  counts?: Record<string, number>;
  /** F20: `X-Total-Hours`, on timesheets. */
  hours?: number;
};

export const initialListData = <Row>(): ListData<Row> => ({ phase: "loading", rows: [], total: 0, refreshing: false, hasLoaded: false });

export type ListEvent<Row> =
  | { type: "request"; silent?: boolean }
  | { type: "success"; rows: Row[]; total: number; at: number; counts?: Record<string, number>; hours?: number }
  | { type: "failure"; message: string; status?: number };

export function listReducer<Row>(state: ListData<Row>, event: ListEvent<Row>): ListData<Row> {
  switch (event.type) {
    case "request":
      // Silent background polls and post-action syncs never flash skeletons or dim existing rows/errors.
      if (event.silent) return state;
      if (!state.hasLoaded) return { ...state, phase: "loading", refreshing: false, error: undefined, errorStatus: undefined };
      return { ...state, refreshing: true };
    case "success":
      return { phase: "ready", rows: event.rows, total: event.total, refreshing: false, hasLoaded: true, updatedAt: event.at, counts: event.counts, hours: event.hours };
    case "failure":
      return { ...state, phase: "failed", refreshing: false, error: event.message, errorStatus: event.status };
  }
}

/** The 15 seconds of DESIGN.md "Fresh data". */
export const REFRESH_MS = 15_000;

/**
 * Whether the timer or a focus event may start a refresh now. Never while the tab is hidden, while rows are selected
 * (the list must not move under a ticked box), or while this list's own request is still running. F20: nor while its section is
 * scrolled off screen (`onScreen` false), so a page of six lists asks only for the ones being read.
 */
export const shouldRefresh = (c: { visible: boolean; paused: boolean; inFlight: boolean; onScreen?: boolean }) =>
  c.visible && c.onScreen !== false && !c.paused && !c.inFlight;

/**
 * F20: a list scrolled back into view asks again at once when its rows are older than one refresh. A list that never stops
 * being on screen keeps the plain 15-second rhythm.
 */
export const isStale = (lastStartedAt: number, now: number, refreshMs = REFRESH_MS) => now - lastStartedAt >= refreshMs;
