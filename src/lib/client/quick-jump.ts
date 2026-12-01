// The quick jump (Cmd+K, Ctrl+K; DESIGN.md "Navigation"): one search field over a short list grouped as People, Shifts and
// On this page. Everything the person types goes to the server (`GET /api/directory?q=` for people, `GET /api/shifts?q=` for
// shifts), which already decides who may see whom. The browser only turns the answers into items, and keys into moves.
// No React in this file, so the rules are tested alone.

import { formatCount, MAX_SEARCH_LENGTH } from "./list-state";
import { kindOfPerson, recordHref } from "./links";
import type { Person } from "./directory";
import type { Role } from "./session";
import { weekday } from "./shift-time";
import type { Shift } from "./types";

/** Quick jump asks 200 ms after typing stops: it is a keyboard tool, a little quicker than a list's 300 ms search. */
export const JUMP_DEBOUNCE_MS = 200;
/** How many of each group the list shows. Short on purpose: type more to narrow it. */
export const JUMP_GROUP_SIZE = 6;
/** At most this many "On this page" lines, so a page of many sections never fills the list. */
const SECTION_LINES = 4;

/** A section of the page being looked at, registered by the page. `search` is the prefix of the list in it that has a search field. */
export type JumpSection = { id: string; label: string; search?: string };

export type JumpGroupName = "people" | "shifts" | "sections";

export type JumpTarget =
  /** Go to another address. */
  | { kind: "href"; href: string }
  /** Scroll to a section of this page. */
  | { kind: "section"; id: string };

export type JumpItem = {
  /** Stable across searches, so the selection can stay on the same line while results arrive. */
  key: string;
  group: JumpGroupName;
  primary: string;
  /** The primary text is an id or other data: print it in the mono cut. */
  mono?: boolean;
  secondary?: string;
  /** What Enter does, in words. */
  hint: string;
  target: JumpTarget;
};

export type JumpGroup = { name: JumpGroupName; label: string; items: JumpItem[] };

export const GROUP_LABELS: Record<JumpGroupName, string> = { people: "People", shifts: "Shifts", sections: "On this page" };

/** What the person typed, as it is searched: trimmed, and no longer than the API accepts. */
export const normalizeQuery = (raw: string): string => raw.trim().replace(/\s+/g, " ").slice(0, MAX_SEARCH_LENGTH);

export type JumpRequest = { group: "people" | "shifts"; path: string; query: Record<string, string | number> };

/**
 * The requests one query makes, and nothing else. People only for the admin: a nurse's or an agency's page is the admin's, so
 * for anyone else a person would be a result they cannot open. Shifts for every role, latest date first (F20: in creation order
 * a search for `RN` showed three-year-old shifts first). An agency searches its own shifts (F20: it jumps to its own work, never to
 * another agency's); a nurse and the admin search every shift (rule 38). An empty query asks for nothing.
 */
export function jumpRequests(query: string, viewer: Role, userId?: string): JumpRequest[] {
  const q = normalizeQuery(query);
  if (q === "") return [];
  const requests: JumpRequest[] = [];
  if (viewer === "admin") requests.push({ group: "people", path: "/api/directory", query: { q, limit: JUMP_GROUP_SIZE } });
  const shifts = viewer === "agency" && userId ? `/api/agencies/${encodeURIComponent(userId)}/shifts` : "/api/shifts";
  requests.push({ group: "shifts", path: shifts, query: { q, limit: JUMP_GROUP_SIZE, sort: "-date" } });
  return requests;
}

/** F20: "People · showing 6 of 420" when the server found more than the list shows, so the person knows to type more. */
export function groupLabel(name: "people" | "shifts" | "sections", shown: number, total: number | undefined): string {
  const label = GROUP_LABELS[name];
  if (name === "sections" || total === undefined || total <= shown) return label;
  return `${label} · showing ${formatCount(shown)} of ${formatCount(total)}`;
}

/** The shifts out of a `/api/shifts` answer. Anything not shaped like one is dropped. */
export function parseShifts(data: unknown): Shift[] {
  if (typeof data !== "object" || data === null || !("shifts" in data) || !Array.isArray(data.shifts)) return [];
  const shifts: Shift[] = [];
  for (const entry of data.shifts as unknown[]) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id === "string" && typeof row.role === "string" && typeof row.date === "string" && typeof row.agencyName === "string" && (row.status === "open" || row.status === "filled")) {
      shifts.push(entry as Shift);
    }
  }
  return shifts;
}

// ---------- What the list holds while requests run ----------

export type JumpResults = {
  /** The query the results below belong to. A late answer for an older one is dropped. */
  query: string;
  people: Person[];
  shifts: Shift[];
  /** F20: what the server found in all, from `X-Total-Count`, so a group can say "showing 6 of 420". */
  peopleTotal?: number;
  shiftsTotal?: number;
  /** Requests still running for `query`. */
  pending: number;
  /** The server's message when a request failed. */
  error?: string;
};

export const emptyResults: JumpResults = { query: "", people: [], shifts: [], pending: 0 };

export type JumpEvent =
  | { type: "search"; query: string; requests: number }
  | { type: "people"; query: string; people: Person[]; total?: number }
  | { type: "shifts"; query: string; shifts: Shift[]; total?: number }
  | { type: "failed"; query: string; message: string };

export function jumpReducer(state: JumpResults, event: JumpEvent): JumpResults {
  if (event.type === "search") {
    // Same query again changes nothing. A new one keeps the old rows on screen until its own arrive (no flash of emptiness),
    // and an empty one clears everything.
    if (event.query === state.query) return state;
    if (event.query === "") return emptyResults;
    return { ...state, query: event.query, pending: event.requests, error: undefined };
  }
  if (event.query !== state.query) return state; // a late answer for an older query
  const pending = Math.max(0, state.pending - 1);
  switch (event.type) {
    case "people":
      return { ...state, people: event.people, peopleTotal: event.total, pending };
    case "shifts":
      return { ...state, shifts: event.shifts, shiftsTotal: event.total, pending };
    case "failed":
      return { ...state, pending, error: event.message };
  }
}

// ---------- Results into items ----------

type ItemInput = {
  query: string;
  results: Pick<JumpResults, "people" | "shifts" | "peopleTotal" | "shiftsTotal">;
  sections: readonly JumpSection[];
  /** The page's address and its query string, for "searched for" lines. */
  pathname: string;
  params: Pick<URLSearchParams, "entries">;
};

const same = (a: string, b: string) => a.toLowerCase().includes(b.toLowerCase());

/** `/admin?audit.q=maria#audit-log`: the page's own address, with that list searched, back on its first page, other lists untouched. */
export function sectionSearchHref(pathname: string, params: Pick<URLSearchParams, "entries">, section: JumpSection, query: string): string {
  const out = new URLSearchParams();
  for (const [name, value] of params.entries()) if (name !== `${section.search}.q` && name !== `${section.search}.page`) out.append(name, value);
  out.set(`${section.search}.q`, query);
  return `${pathname}?${out.toString()}#${section.id}`;
}

function sectionItems(input: ItemInput, q: string): JumpItem[] {
  const goTo = (section: JumpSection): JumpItem => ({
    key: `section:${section.id}`,
    group: "sections",
    primary: section.label,
    hint: "Go to section",
    target: { kind: "section", id: section.id },
  });
  if (q === "") return input.sections.slice(0, SECTION_LINES).map(goTo);
  // A section whose name matches, then each list that can be searched for exactly what was typed.
  const named = input.sections.filter((section) => same(section.label, q)).map(goTo);
  const searched = input.sections
    .filter((section) => section.search)
    .map((section): JumpItem => ({
      key: `search:${section.id}`,
      group: "sections",
      primary: `${section.label}, searched for “${q}”`,
      hint: "Go to section",
      target: { kind: "href", href: sectionSearchHref(input.pathname, input.params, section, q) },
    }));
  return [...named, ...searched].slice(0, SECTION_LINES);
}

/** The list's groups in order: People, Shifts, On this page. An empty group is left out. */
export function buildGroups(input: ItemInput): JumpGroup[] {
  const q = normalizeQuery(input.query);
  const people: JumpItem[] = input.results.people.flatMap((person): JumpItem[] => {
    const kind = kindOfPerson(person.role);
    // The admin has no page of their own: not a result.
    if (!kind) return [];
    return [{ key: `person:${person.id}`, group: "people", primary: person.name, secondary: person.id, hint: kind === "nurse" ? "Open nurse" : "Open agency", target: { kind: "href", href: recordHref(kind, person.id) } }];
  });
  const shifts: JumpItem[] = input.results.shifts.map((shift) => ({
    key: `shift:${shift.id}`,
    group: "shifts",
    primary: shift.id,
    mono: true,
    secondary: `${shift.role} · ${weekday(shift.date)} ${shift.date} · ${shift.agencyName} · ${shift.status}`,
    hint: "Open shift",
    target: { kind: "href", href: recordHref("shift", shift.id) },
  }));
  const shownPeople = people.slice(0, JUMP_GROUP_SIZE);
  const shownShifts = shifts.slice(0, JUMP_GROUP_SIZE);
  // The admin's own row is dropped above, so the total is cut by what was dropped from this page.
  const peopleTotal = input.results.peopleTotal === undefined ? undefined : input.results.peopleTotal - (input.results.people.length - people.length);
  const groups: JumpGroup[] = [
    { name: "people", label: groupLabel("people", shownPeople.length, peopleTotal), items: shownPeople },
    { name: "shifts", label: groupLabel("shifts", shownShifts.length, input.results.shiftsTotal), items: shownShifts },
    { name: "sections", label: GROUP_LABELS.sections, items: sectionItems(input, q) },
  ];
  return groups.filter((group) => group.items.length > 0);
}

export const flatten = (groups: readonly JumpGroup[]): JumpItem[] => groups.flatMap((group) => group.items);

// ---------- Keys ----------

export type MoveKey = "ArrowDown" | "ArrowUp" | "Home" | "End";

export const isMoveKey = (key: string): key is MoveKey => key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End";

/** The selected line after a key. Arrows wrap round the ends, so a keyboard never gets stuck at the bottom. -1 means none yet. */
export function moveSelection(index: number, count: number, key: MoveKey): number {
  if (count <= 0) return -1;
  switch (key) {
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "ArrowDown":
      return index < 0 ? 0 : (index + 1) % count;
    case "ArrowUp":
      return index < 0 ? count - 1 : (index - 1 + count) % count;
  }
}

/**
 * Where the selection sits after the items changed (results arrived): on the same line if it is still there, otherwise on
 * the first. So a late answer never moves the highlight out from under someone who already pressed ArrowDown.
 */
export function reconcileSelection(previousKey: string | undefined, items: readonly JumpItem[]): number {
  if (items.length === 0) return -1;
  const at = previousKey === undefined ? -1 : items.findIndex((item) => item.key === previousKey);
  return at >= 0 ? at : 0;
}

/** What the screen reader hears when the list changes: "3 results", "Searching", "Nothing matches". */
export function announce(count: number, searching: boolean, query: string): string {
  if (count > 0) return `${count} ${count === 1 ? "result" : "results"}`;
  if (searching) return "Searching";
  return query === "" ? "" : "Nothing matches";
}
