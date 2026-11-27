// A list's search, filter, sort and page live in the address, so back, refresh and "open in a new tab" keep the place
// (DESIGN.md section 7, "URL state"). Each list owns the keys that start with its prefix, so two lists on one page
// never touch each other: `/admin?shifts.status=open&audit.outcome=denied&audit.page=3`. No React in this file.

/** The page sizes the API allows (its limit is 100). */
export const PAGE_SIZES = [10, 25, 50, 100] as const;
/** The API refuses a longer `q`. */
export const MAX_SEARCH_LENGTH = 100;
/** The filter value that means "no filter". A list whose default is another value (credentials open on `pending`) writes it. */
export const ALL = "all";

export type ListConfig = {
  /** `shifts`, `audit`, `open`... The keys in the address are `{prefix}.q`, `.status`, `.sort`, `.page`, `.rows`. */
  prefix: string;
  /** The API parameter the filter sends, and the name of its key in the address. `status` unless the list says otherwise. */
  filterParam?: "status" | "reason" | "outcome" | "kind";
  /** Every value the filter may take besides "all". A value outside it is ignored. */
  filters?: readonly string[];
  defaultFilter?: string;
  /** `field` or `-field`. Empty means the server's own order. */
  defaultSort?: string;
  /** The fields the API can sort this list by. A sort outside it is ignored. */
  sorts?: readonly string[];
  /** 25 for a page's first list, 10 for the others. */
  defaultRows?: number;
};

export type ListState = {
  q: string;
  filter: string;
  sort: string;
  /** 1-based. */
  page: number;
  rows: number;
};

type Params = { get(name: string): string | null; entries(): IterableIterator<[string, string]> };

const filterParamOf = (config: ListConfig) => config.filterParam ?? "status";
const key = (config: ListConfig, name: string) => `${config.prefix}.${name}`;

export const defaultsOf = (config: ListConfig): ListState => ({
  q: "",
  filter: config.defaultFilter ?? ALL,
  sort: config.defaultSort ?? "",
  page: 1,
  rows: config.defaultRows ?? 10,
});

const isAllowedRows = (rows: number) => PAGE_SIZES.some((size) => size === rows);

/** Whether `sort` is `field` or `-field` for a field the list allows. */
const isAllowedSort = (config: ListConfig, sort: string) => (config.sorts ?? []).some((field) => field === sort || `-${field}` === sort);

/** The list's state out of the address. Anything missing, malformed or not allowed falls back to the default. */
export function parseListState(params: Pick<Params, "get">, config: ListConfig): ListState {
  const state = defaultsOf(config);

  const q = params.get(key(config, "q"))?.trim().slice(0, MAX_SEARCH_LENGTH);
  if (q) state.q = q;

  const filter = params.get(key(config, filterParamOf(config)));
  if (filter && (filter === ALL || config.filters === undefined || config.filters.includes(filter))) state.filter = filter;

  const sort = params.get(key(config, "sort"));
  if (sort && isAllowedSort(config, sort)) state.sort = sort;

  const page = Number(params.get(key(config, "page")));
  if (Number.isInteger(page) && page >= 1) state.page = page;

  const rows = Number(params.get(key(config, "rows")));
  if (isAllowedRows(rows)) state.rows = rows;

  return state;
}

/**
 * The address for a list after a change. Other lists' keys and unrelated parameters stay as they are. A value equal to
 * the default is left out. Changing the search, filter, sort or rows sends the list back to page 1.
 */
export function listHref(
  pathname: string,
  params: Pick<Params, "entries">,
  config: ListConfig,
  patch: Partial<ListState>,
  current: ListState,
): string {
  const next: ListState = { ...current, ...patch };
  if (patch.page === undefined && (patch.q !== undefined || patch.filter !== undefined || patch.sort !== undefined || patch.rows !== undefined)) next.page = 1;

  const mine = [key(config, "q"), key(config, filterParamOf(config)), key(config, "sort"), key(config, "page"), key(config, "rows")];
  const out = new URLSearchParams();
  for (const [name, value] of params.entries()) if (!mine.includes(name)) out.append(name, value);

  const defaults = defaultsOf(config);
  const q = next.q.trim().slice(0, MAX_SEARCH_LENGTH);
  if (q !== "") out.set(key(config, "q"), q);
  if (next.filter !== defaults.filter) out.set(key(config, filterParamOf(config)), next.filter);
  if (next.sort !== defaults.sort) out.set(key(config, "sort"), next.sort);
  if (next.page !== 1) out.set(key(config, "page"), String(next.page));
  if (next.rows !== defaults.rows) out.set(key(config, "rows"), String(next.rows));

  const text = out.toString();
  return text ? `${pathname}?${text}` : pathname;
}

/** The query the API takes for this state. The search and the filter are sent only when set, so the spec's plain lists are untouched. */
export function toApiQuery(state: ListState, config: ListConfig): Record<string, string | number> {
  const query: Record<string, string | number> = { limit: state.rows, offset: (state.page - 1) * state.rows };
  if (state.q.trim() !== "") query.q = state.q.trim();
  if (state.filter !== ALL) query[filterParamOf(config)] = state.filter;
  if (state.sort !== "") query.sort = state.sort;
  return query;
}

/** Click on a sortable heading: a new field starts ascending, the current one flips. */
export function nextSort(current: string, field: string): string {
  return current === field ? `-${field}` : field;
}

/** `aria-sort` for a heading. */
export function sortDirection(current: string, field: string): "ascending" | "descending" | undefined {
  if (current === field) return "ascending";
  if (current === `-${field}`) return "descending";
  return undefined;
}

export const pageCount = (total: number, rows: number) => Math.max(1, Math.ceil(total / rows));

/** The last page that has rows. Used when a list shrinks under the person (rows were cancelled while on page 4). */
export const clampPage = (page: number, total: number, rows: number) => Math.min(page, pageCount(total, rows));

const numbers = new Intl.NumberFormat("en-US");
export const formatCount = (value: number) => numbers.format(value);

/** The two numbers of "Showing 26–50 of 6,002". With the whole list on screen it is "Showing 3 of 3". */
export function showingParts(offset: number, shown: number, total: number): { range: string; total: string } {
  const all = formatCount(total);
  if (shown <= 0) return { range: "0", total: all };
  if (offset === 0 && shown === total) return { range: formatCount(shown), total: all };
  if (shown === 1) return { range: formatCount(offset + 1), total: all };
  return { range: `${formatCount(offset + 1)}–${formatCount(offset + shown)}`, total: all };
}
