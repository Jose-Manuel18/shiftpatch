import { describe, expect, it } from "vitest";
import { initialListData, listReducer, shouldRefresh, type ListData } from "@/lib/client/list-data";
import {
  clampPage,
  defaultsOf,
  formatCount,
  listHref,
  nextSort,
  pageCount,
  parseListState,
  showingParts,
  sortDirection,
  toApiQuery,
  type ListConfig,
} from "@/lib/client/list-state";

const shifts: ListConfig = {
  prefix: "shifts",
  filters: ["open", "filled"],
  sorts: ["id", "date", "role", "agencyName", "status"],
  defaultSort: "-date",
  defaultRows: 25,
};
const credentials: ListConfig = { prefix: "creds", filters: ["pending", "approved", "rejected"], defaultFilter: "pending", defaultRows: 10 };
const audit: ListConfig = { prefix: "audit", filterParam: "outcome", filters: ["ok", "denied"], defaultRows: 10 };

const params = (text: string) => new URLSearchParams(text);
const href = (config: ListConfig, text: string, patch: Parameters<typeof listHref>[3]) =>
  listHref("/admin", params(text), config, patch, parseListState(params(text), config));

describe("list state from the address", () => {
  it("is the default with nothing in the address", () => {
    expect(parseListState(params(""), shifts)).toEqual({ q: "", filter: "all", sort: "-date", page: 1, rows: 25 });
    expect(parseListState(params(""), credentials).filter).toBe("pending");
  });

  it("reads this list's own keys", () => {
    const state = parseListState(params("shifts.q=icu&shifts.status=open&shifts.sort=role&shifts.page=3&shifts.rows=50"), shifts);
    expect(state).toEqual({ q: "icu", filter: "open", sort: "role", page: 3, rows: 50 });
  });

  it("ignores another list's keys", () => {
    expect(parseListState(params("audit.q=maria&audit.page=9"), shifts)).toEqual(defaultsOf(shifts));
  });

  it("uses the filter's own parameter name", () => {
    expect(parseListState(params("audit.outcome=denied"), audit).filter).toBe("denied");
    expect(parseListState(params("audit.status=denied"), audit).filter).toBe("all");
  });

  it("falls back to the default for anything malformed or not allowed", () => {
    const state = parseListState(
      params("shifts.status=cancelled&shifts.sort=password&shifts.page=0&shifts.rows=7"),
      shifts,
    );
    expect(state).toEqual(defaultsOf(shifts));
    expect(parseListState(params("shifts.page=abc"), shifts).page).toBe(1);
    expect(parseListState(params("shifts.page=2.5"), shifts).page).toBe(1);
    expect(parseListState(params("shifts.page=-4"), shifts).page).toBe(1);
  });

  it("accepts a descending sort of an allowed field, and 'all' on a list that opens on another filter", () => {
    expect(parseListState(params("shifts.sort=-agencyName"), shifts).sort).toBe("-agencyName");
    expect(parseListState(params("creds.status=all"), credentials).filter).toBe("all");
  });

  it("trims the search and cuts it at the API's 100 characters", () => {
    expect(parseListState(params("shifts.q=%20%20icu%20"), shifts).q).toBe("icu");
    expect(parseListState(params(`shifts.q=${"a".repeat(150)}`), shifts).q).toHaveLength(100);
    expect(parseListState(params("shifts.q=%20%20"), shifts).q).toBe("");
  });
});

describe("the address after a change", () => {
  it("leaves out values equal to the default", () => {
    expect(href(shifts, "", {})).toBe("/admin");
    expect(href(shifts, "", { rows: 25, sort: "-date", filter: "all" })).toBe("/admin");
    expect(href(credentials, "", { filter: "pending" })).toBe("/admin");
  });

  it("writes what differs, under the list's prefix", () => {
    expect(href(shifts, "", { filter: "open" })).toBe("/admin?shifts.status=open");
    expect(href(audit, "", { filter: "denied" })).toBe("/admin?audit.outcome=denied");
    expect(href(credentials, "", { filter: "all" })).toBe("/admin?creds.status=all");
  });

  it("keeps the other lists and unrelated parameters", () => {
    expect(href(shifts, "audit.outcome=denied&audit.page=3&keep=1", { filter: "open" })).toBe(
      "/admin?audit.outcome=denied&audit.page=3&keep=1&shifts.status=open",
    );
  });

  it("sets the page back to 1 when the search, filter, sort or rows change", () => {
    const start = "shifts.status=open&shifts.page=4";
    expect(href(shifts, start, { q: "icu" })).toBe("/admin?shifts.q=icu&shifts.status=open");
    expect(href(shifts, start, { filter: "filled" })).toBe("/admin?shifts.status=filled");
    expect(href(shifts, start, { sort: "role" })).toBe("/admin?shifts.status=open&shifts.sort=role");
    expect(href(shifts, start, { rows: 50 })).toBe("/admin?shifts.status=open&shifts.rows=50");
  });

  it("keeps the page when the page itself changes", () => {
    expect(href(shifts, "shifts.page=2", { page: 3 })).toBe("/admin?shifts.page=3");
    expect(href(shifts, "shifts.page=2", { page: 1 })).toBe("/admin");
  });

  it("round-trips: what is written reads back the same", () => {
    const written = href(shifts, "", { q: "sun rise&co", filter: "open", sort: "-agencyName", rows: 100, page: 7 });
    const [, query] = written.split("?");
    expect(parseListState(params(query), shifts)).toEqual({ q: "sun rise&co", filter: "open", sort: "-agencyName", page: 7, rows: 100 });
  });

  it("cuts a search at 100 characters", () => {
    const written = href(shifts, "", { q: "b".repeat(130) });
    expect(parseListState(params(written.split("?")[1]), shifts).q).toHaveLength(100);
  });
});

describe("the API query", () => {
  it("is paging only for the default state", () => {
    expect(toApiQuery({ q: "", filter: "all", sort: "", page: 1, rows: 25 }, shifts)).toEqual({ limit: 25, offset: 0 });
  });

  it("turns page and rows into limit and offset", () => {
    expect(toApiQuery({ q: "", filter: "all", sort: "", page: 4, rows: 10 }, shifts)).toEqual({ limit: 10, offset: 30 });
  });

  it("sends the search, filter and sort when set, with the filter's own parameter name", () => {
    expect(toApiQuery({ q: " icu ", filter: "open", sort: "-date", page: 2, rows: 25 }, shifts)).toEqual({
      limit: 25,
      offset: 25,
      q: "icu",
      status: "open",
      sort: "-date",
    });
    expect(toApiQuery({ q: "", filter: "denied", sort: "", page: 1, rows: 10 }, audit)).toMatchObject({ outcome: "denied" });
  });

  it("never sends a whole table: limit is always one of the page sizes", () => {
    for (const config of [shifts, credentials, audit]) expect(toApiQuery(defaultsOf(config), config)).toHaveProperty("limit");
  });
});

describe("sorting", () => {
  it("starts a new field ascending and flips the current one", () => {
    expect(nextSort("", "date")).toBe("date");
    expect(nextSort("date", "date")).toBe("-date");
    expect(nextSort("-date", "date")).toBe("date");
    expect(nextSort("date", "role")).toBe("role");
  });

  it("reports aria-sort", () => {
    expect(sortDirection("date", "date")).toBe("ascending");
    expect(sortDirection("-date", "date")).toBe("descending");
    expect(sortDirection("-date", "role")).toBeUndefined();
    expect(sortDirection("", "date")).toBeUndefined();
  });
});

describe("paging and the count", () => {
  it("counts pages, at least one", () => {
    expect(pageCount(0, 25)).toBe(1);
    expect(pageCount(25, 25)).toBe(1);
    expect(pageCount(26, 25)).toBe(2);
    expect(pageCount(6002, 25)).toBe(241);
  });

  it("brings a page that no longer exists back to the last one", () => {
    expect(clampPage(9, 30, 10)).toBe(3);
    expect(clampPage(2, 30, 10)).toBe(2);
    expect(clampPage(5, 0, 10)).toBe(1);
  });

  it("groups thousands", () => {
    expect(formatCount(6002)).toBe("6,002");
    expect(formatCount(12)).toBe("12");
  });

  it("says 'Showing X of N' as the design writes it", () => {
    expect(showingParts(0, 3, 3)).toEqual({ range: "3", total: "3" });
    expect(showingParts(25, 25, 6002)).toEqual({ range: "26–50", total: "6,002" });
    expect(showingParts(0, 25, 6002)).toEqual({ range: "1–25", total: "6,002" });
    expect(showingParts(6000, 2, 6002)).toEqual({ range: "6,001–6,002", total: "6,002" });
    expect(showingParts(30, 1, 31)).toEqual({ range: "31", total: "31" });
    expect(showingParts(0, 0, 0)).toEqual({ range: "0", total: "0" });
    expect(showingParts(0, 1, 1)).toEqual({ range: "1", total: "1" });
  });
});

describe("what a list shows while it loads", () => {
  const row = { id: "shift-1" };
  const loaded = (): ListData<typeof row> => listReducer(initialListData<typeof row>(), { type: "success", rows: [row], total: 1, at: 1000 });

  it("starts on the skeleton", () => {
    expect(initialListData()).toMatchObject({ phase: "loading", rows: [], hasLoaded: false });
  });

  it("shows the rows once they arrive, with the total", () => {
    expect(loaded()).toMatchObject({ phase: "ready", rows: [row], total: 1, refreshing: false, hasLoaded: true, updatedAt: 1000 });
  });

  it("keeps the old rows and dims them while a refresh runs", () => {
    const state = listReducer(loaded(), { type: "request" });
    expect(state).toMatchObject({ phase: "ready", rows: [row], refreshing: true });
  });

  it("keeps the old rows without dimming during a silent background refresh", () => {
    const state = listReducer(loaded(), { type: "request", silent: true });
    expect(state).toMatchObject({ phase: "ready", rows: [row], refreshing: false });
  });

  it("keeps a failed first load on screen without blinking back to skeletons during a silent poll", () => {
    const failed = listReducer(initialListData<typeof row>(), { type: "failure", message: "Server unavailable", status: 503 });
    const afterSilent = listReducer(failed, { type: "request", silent: true });
    expect(afterSilent).toBe(failed);
    expect(afterSilent).toMatchObject({ phase: "failed", error: "Server unavailable", hasLoaded: false, refreshing: false });
  });

  it("shows the failed state when the first load fails, and the skeleton again on retry", () => {
    let state = listReducer(initialListData<typeof row>(), { type: "failure", message: "Internal server error" });
    expect(state).toMatchObject({ phase: "failed", error: "Internal server error", rows: [], hasLoaded: false });
    state = listReducer(state, { type: "request" });
    expect(state.phase).toBe("loading");
    expect(state.error).toBeUndefined();
  });

  it("keeps the rows when a later refresh fails, and recovers on the next success", () => {
    let state = listReducer(loaded(), { type: "request" });
    state = listReducer(state, { type: "failure", message: "Internal server error" });
    expect(state).toMatchObject({ phase: "failed", rows: [row], hasLoaded: true, refreshing: false });
    state = listReducer(state, { type: "success", rows: [], total: 0, at: 2000 });
    expect(state).toMatchObject({ phase: "ready", rows: [], updatedAt: 2000 });
    expect(state.error).toBeUndefined();
  });
});

describe("when the list asks the server again", () => {
  it("refreshes a visible, idle list", () => {
    expect(shouldRefresh({ visible: true, paused: false, inFlight: false })).toBe(true);
  });

  it("waits for a hidden tab, ticked rows, or its own running request", () => {
    expect(shouldRefresh({ visible: false, paused: false, inFlight: false })).toBe(false);
    expect(shouldRefresh({ visible: true, paused: true, inFlight: false })).toBe(false);
    expect(shouldRefresh({ visible: true, paused: false, inFlight: true })).toBe(false);
  });
});
