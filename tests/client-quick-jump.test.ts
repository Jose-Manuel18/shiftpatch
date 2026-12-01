import { describe, expect, it } from "vitest";
import {
  JUMP_GROUP_SIZE,
  announce,
  buildGroups,
  emptyResults,
  flatten,
  jumpReducer,
  jumpRequests,
  groupLabel,
  moveSelection,
  normalizeQuery,
  parseShifts,
  reconcileSelection,
  sectionSearchHref,
  type JumpItem,
  type JumpResults,
  type JumpSection,
} from "@/lib/client/quick-jump";
import type { Shift } from "@/lib/client/types";

const shift = (over: Partial<Shift> = {}): Shift => ({
  id: "shift-1",
  agencyId: "agency-a",
  agencyName: "Sunrise Health Staffing",
  role: "RN",
  date: "2026-10-02",
  startTime: "07:00",
  endTime: "19:00",
  status: "open",
  claimedBy: null,
  ...over,
});

const sections: JumpSection[] = [
  { id: "shifts", label: "Shifts", search: "shifts" },
  { id: "credentials", label: "Credentials", search: "credentials" },
  { id: "audit-log", label: "Audit log", search: "audit" },
];

describe("what a query asks the server", () => {
  it("asks for nothing while the field is empty", () => {
    expect(jumpRequests("", "admin")).toEqual([]);
    expect(jumpRequests("   ", "admin")).toEqual([]);
  });

  it("the admin searches people and shifts, with the same words, one short page each, newest shifts first (F20)", () => {
    expect(jumpRequests("  maria  lopez ", "admin", "admin-1")).toEqual([
      { group: "people", path: "/api/directory", query: { q: "maria lopez", limit: JUMP_GROUP_SIZE } },
      { group: "shifts", path: "/api/shifts", query: { q: "maria lopez", limit: JUMP_GROUP_SIZE, sort: "-date" } },
    ]);
  });

  it("a nurse searches every shift, and no people: a person's page is the admin's, so a person would be a dead end", () => {
    expect(jumpRequests("shift-2", "nurse", "nurse-1")).toEqual([{ group: "shifts", path: "/api/shifts", query: { q: "shift-2", limit: JUMP_GROUP_SIZE, sort: "-date" } }]);
  });

  it("an agency searches only its own shifts (F20): another agency's shift is not its work", () => {
    expect(jumpRequests("rn", "agency", "agency-a")).toEqual([
      { group: "shifts", path: "/api/agencies/agency-a/shifts", query: { q: "rn", limit: JUMP_GROUP_SIZE, sort: "-date" } },
    ]);
  });

  it("names a group's total when the server found more than it shows (F20)", () => {
    expect(groupLabel("people", 6, 420)).toBe("People · showing 6 of 420");
    expect(groupLabel("shifts", 6, 1850)).toBe("Shifts · showing 6 of 1,850");
    expect(groupLabel("shifts", 3, 3)).toBe("Shifts");
    expect(groupLabel("shifts", 3, undefined)).toBe("Shifts");
    expect(groupLabel("sections", 4, 10)).toBe("On this page");
  });

  it("never sends a search longer than the API takes", () => {
    expect(normalizeQuery("x".repeat(300))).toHaveLength(100);
  });
});

describe("results into the grouped list", () => {
  const base = { sections, pathname: "/admin", params: new URLSearchParams("shifts.status=open") };

  it("with an empty query it lists the sections of the page, under 'On this page'", () => {
    const groups = buildGroups({ ...base, query: "", results: emptyResults });
    expect(groups.map((group) => group.label)).toEqual(["On this page"]);
    expect(groups[0].items.map((item) => item.primary)).toEqual(["Shifts", "Credentials", "Audit log"]);
    expect(groups[0].items[0].target).toEqual({ kind: "section", id: "shifts" });
  });

  it("orders the groups People, Shifts, On this page, and leaves an empty one out", () => {
    const groups = buildGroups({
      ...base,
      query: "mar",
      results: { people: [{ id: "nurse-1", name: "Maria Lopez", role: "nurse" }], shifts: [shift({ id: "shift-9" })] },
    });
    expect(groups.map((group) => group.name)).toEqual(["people", "shifts", "sections"]);
    const noPeople = buildGroups({ ...base, query: "mar", results: { people: [], shifts: [shift()] } });
    expect(noPeople.map((group) => group.name)).toEqual(["shifts", "sections"]);
  });

  it("a person opens their own page: a nurse at /nurses, an agency at /agencies. The admin is not a result", () => {
    const [people] = buildGroups({
      ...base,
      query: "a",
      results: {
        people: [
          { id: "nurse-1", name: "Maria Lopez", role: "nurse" },
          { id: "agency-a", name: "Sunrise Health Staffing", role: "agency" },
          { id: "admin-1", name: "Alex Kim", role: "admin" },
        ],
        shifts: [],
      },
    });
    expect(people.items.map((item) => [item.primary, item.target])).toEqual([
      ["Maria Lopez", { kind: "href", href: "/nurses/nurse-1" }],
      ["Sunrise Health Staffing", { kind: "href", href: "/agencies/agency-a" }],
    ]);
    expect(people.items[0].hint).toBe("Open nurse");
    expect(people.items[1].hint).toBe("Open agency");
  });

  it("a shift opens its page and prints what the server sent about it", () => {
    const [group] = buildGroups({ ...base, query: "shift-1", results: { people: [], shifts: [shift()] } });
    expect(group.items[0]).toMatchObject({
      primary: "shift-1",
      mono: true,
      secondary: "RN · Fri 2026-10-02 · Sunrise Health Staffing · open",
      target: { kind: "href", href: "/shifts/shift-1" },
    });
  });

  it("offers each searchable section 'searched for' what was typed, other lists in the address untouched", () => {
    const groups = buildGroups({ ...base, query: "maria", results: emptyResults });
    const items = groups[0].items;
    expect(items.map((item) => item.primary)).toEqual(["Shifts, searched for “maria”", "Credentials, searched for “maria”", "Audit log, searched for “maria”"]);
    expect(items[2].target).toEqual({ kind: "href", href: "/admin?shifts.status=open&audit.q=maria#audit-log" });
  });

  it("a section whose name matches is offered first, to go to it", () => {
    const [group] = buildGroups({ ...base, query: "audit", results: emptyResults });
    expect(group.items[0]).toMatchObject({ primary: "Audit log", hint: "Go to section", target: { kind: "section", id: "audit-log" } });
    expect(group.items[1].primary).toBe("Shifts, searched for “audit”");
  });

  it("a new search in a section goes back to that list's first page", () => {
    const href = sectionSearchHref("/admin", new URLSearchParams("audit.q=old&audit.page=4&shifts.page=2"), sections[2], "new stuff");
    expect(href).toBe("/admin?shifts.page=2&audit.q=new+stuff#audit-log");
  });

  it("shows only a short page of each group", () => {
    const many = Array.from({ length: 12 }, (_, n) => shift({ id: `shift-${n + 1}` }));
    const [group] = buildGroups({ ...base, query: "shift", results: { people: [], shifts: many } });
    expect(group.items).toHaveLength(JUMP_GROUP_SIZE);
  });

  it("drops anything in a shifts answer that is not a shift", () => {
    expect(parseShifts({ shifts: [shift(), { id: 3 }, null, "x"] })).toHaveLength(1);
    expect(parseShifts({ nope: [] })).toEqual([]);
  });
});

describe("the keyboard model", () => {
  it("arrows move one line and wrap round the ends", () => {
    expect(moveSelection(0, 3, "ArrowDown")).toBe(1);
    expect(moveSelection(2, 3, "ArrowDown")).toBe(0);
    expect(moveSelection(0, 3, "ArrowUp")).toBe(2);
    expect(moveSelection(1, 3, "ArrowUp")).toBe(0);
  });

  it("Home and End go to the first and last line; no lines means nothing selected", () => {
    expect(moveSelection(1, 5, "Home")).toBe(0);
    expect(moveSelection(1, 5, "End")).toBe(4);
    expect(moveSelection(0, 0, "ArrowDown")).toBe(-1);
  });

  const item = (key: string): JumpItem => ({ key, group: "shifts", primary: key, hint: "Open shift", target: { kind: "href", href: "/" } });

  it("keeps the highlight on the same line when results arrive, and falls back to the first", () => {
    const items = [item("a"), item("b"), item("c")];
    expect(reconcileSelection("b", items)).toBe(1);
    expect(reconcileSelection("gone", items)).toBe(0);
    expect(reconcileSelection(undefined, items)).toBe(0);
    expect(reconcileSelection("a", [])).toBe(-1);
  });

  it("tells a screen reader what changed", () => {
    expect(announce(3, false, "mar")).toBe("3 results");
    expect(announce(1, false, "mar")).toBe("1 result");
    expect(announce(0, true, "mar")).toBe("Searching");
    expect(announce(0, false, "mar")).toBe("Nothing matches");
    expect(announce(0, false, "")).toBe("");
  });
});

describe("answers that arrive late", () => {
  const people = [{ id: "nurse-1", name: "Maria Lopez", role: "nurse" }];

  it("counts the requests of a query down as each answers", () => {
    let state: JumpResults = jumpReducer(emptyResults, { type: "search", query: "mar", requests: 2 });
    expect(state.pending).toBe(2);
    state = jumpReducer(state, { type: "people", query: "mar", people });
    expect(state.pending).toBe(1);
    state = jumpReducer(state, { type: "shifts", query: "mar", shifts: [shift()] });
    expect(state).toMatchObject({ pending: 0, people, shifts: [shift()] });
  });

  it("drops an answer for an older query", () => {
    let state = jumpReducer(emptyResults, { type: "search", query: "ma", requests: 1 });
    state = jumpReducer(state, { type: "search", query: "mar", requests: 1 });
    const after = jumpReducer(state, { type: "people", query: "ma", people });
    expect(after).toBe(state);
  });

  it("keeps the old rows while a new query loads, and clears them when the field is emptied", () => {
    let state = jumpReducer(emptyResults, { type: "search", query: "ma", requests: 1 });
    state = jumpReducer(state, { type: "people", query: "ma", people });
    state = jumpReducer(state, { type: "search", query: "mar", requests: 1 });
    expect(state.people).toEqual(people);
    expect(jumpReducer(state, { type: "search", query: "", requests: 0 })).toEqual(emptyResults);
  });

  it("keeps the server's words when a request fails", () => {
    let state = jumpReducer(emptyResults, { type: "search", query: "mar", requests: 1 });
    state = jumpReducer(state, { type: "failed", query: "mar", message: "Forbidden" });
    expect(state).toMatchObject({ pending: 0, error: "Forbidden" });
  });

  it("flattens the groups in the order they are drawn, so the arrows match the screen", () => {
    const groups = buildGroups({
      query: "mar",
      results: { people, shifts: [shift()] },
      sections,
      pathname: "/admin",
      params: new URLSearchParams(),
    });
    expect(flatten(groups).map((entry) => entry.group)).toEqual(["people", "shifts", "sections", "sections", "sections"]);
  });
});
