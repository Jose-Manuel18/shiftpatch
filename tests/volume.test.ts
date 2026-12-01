import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as agencyCounts } from "@/app/api/agencies/[agencyId]/shifts/counts/route";
import { GET as agencyShifts } from "@/app/api/agencies/[agencyId]/shifts/route";
import { GET as auditExport } from "@/app/api/audit-log/export/route";
import { GET as auditLogList } from "@/app/api/audit-log/route";
import { GET as cancellationList } from "@/app/api/cancellations/route";
import { GET as credentialList } from "@/app/api/credentials/route";
import { GET as directoryList } from "@/app/api/directory/route";
import { GET as emailList } from "@/app/api/emails/route";
import { GET as myAnalytics, PUT as setMyAnalytics } from "@/app/api/me/analytics/route";
import { GET as shiftById } from "@/app/api/shifts/[id]/route";
import { GET as shiftCounts } from "@/app/api/shifts/counts/route";
import { GET as shiftList } from "@/app/api/shifts/route";
import { GET as timesheetExport } from "@/app/api/timesheets/export/route";
import { GET as timesheetList } from "@/app/api/timesheets/route";
import { db } from "@/db/client";
import { seed } from "@/db/seed";
import { AUDIT_SORT_FIELDS } from "@/lib/audit-log";
import { CANCELLATION_SORT_FIELDS } from "@/lib/cancellations";
import { CREDENTIAL_SORT_FIELDS } from "@/lib/credentials";
import { EMAIL_SORT_FIELDS } from "@/lib/emails";
import { SHIFT_SORT_FIELDS } from "@/lib/shifts";
import { TIMESHEET_SORT_FIELDS } from "@/lib/timesheets";
import { call, type SeedUser } from "./api";
import { recorder } from "./recorder";

/**
 * B5: volume test. Loads the volume below on top of the seed, calls the real route handlers, records
 * the SQL each one sends and runs EXPLAIN ANALYZE on it. The pass or fail is what the plan reads, not the clock:
 *
 *   A paged request may look at no more than `10 x (offset + limit) + 1,000` rows of any big table
 *   (shifts, audit_log, credentials, cancellations, email_log). "Looked at" is rows returned plus rows thrown away
 *   by a filter or an index recheck, over every loop. A page read from an index looks at about
 *   `offset + limit` rows. A Seq Scan, or an index walked end to end because a filter rejects most rows,
 *   looks at the whole table and fails. So does sorting all of a table's rows to take the top 50.
 *   Reading the rows is the cost that grows with the table, so it is counted, not guessed from node names.
 *
 * Each request is also timed (median of 3 runs). The ceilings are generous on purpose, so CI never flakes.
 * `VOLUME_SCALE=10` multiplies every table by 10 (120,000 shifts, 500,000 audit rows). It is for a
 * person to run by hand and is never switched on in CI.
 *
 * What may read more than a page, and why (each case is named in the request list below):
 *   (a) `full`: the spec's `GET /api/shifts` and `GET /api/agencies/:id/shifts` with no `limit`. The spec
 *       says they list every row, so they must read every matching row. Ceiling: 2 s.
 *   (b) The `count(*)` behind `X-Total-Count`, and the counts routes. They must touch every matching row.
 *       They are not plan-checked, but their time is part of the request's time.
 *   (d) `topN`: a `sort` on a column that has no index and cannot have one (a name from a joined table,
 *       an enum cast to text, `hours`). Postgres keeps only the best `limit` rows in a Top-N sort, so
 *       memory stays small, but it reads every matching row.
 *   (e) `q` search (B12). The search finds the matching row ids field by field, each with its own index (a trigram
 *       index, or the foreign key's index for a name), combines them with UNION and then reads those rows by primary
 *       key. `X-Total-Count` has to touch every match anyway, so a `q` request may read about as many rows as
 *       match: its budget is `10 x (offset + limit) + 1,000 + 4 x matches`, and its time ceiling grows by
 *       `matches / 10,000`. `matches` is the rows `q` finds alone (plus the caller's scope), because the search finds
 *       those first and the other filters only cut them down. A search that matches little gets the plain budget,
 *       so a plan that walks the whole table for it fails, whatever its node types are. A trigram bitmap scan is
 *       not counted, because it is the way to find part of a word without reading the table.
 *   (f) A search inside a small scope (an agency's shifts, a nurse's credentials) for text that matches a large share of
 *       the table, such as `q=lpn` inside an agency with no LPN shifts, gets the same budget as any other `q`, where
 *       `matches` is counted inside the caller's scope (B13). The scope is passed into every branch of the search and a
 *       composite `btree_gin` index (migration 0006) answers it, so the rows `q` matches outside the scope are never read.
 *       One bound is added for a small scope: a search may read the whole scope, up to 2,500 rows, because walking
 *       a scope's own btree range is bounded by the scope, not by the table, and costs about the same as the GIN probe
 *       (2,000 rows: 1.1 ms against 0.77 ms). The rule is `read <= max(4 x matches + 10 x (offset + limit) + 1,000, min(scopeRows, 2,500))`.
 *       Above 2,500 rows the planner chooses the GIN index by itself and only the normal budget applies.
 *   (g) A date window (B15, `from` and `to`) is a plain range on `shifts.date`, served by the date indexes. The page and the
 *       ordering are checked as for any list: a window gets the plain budget, and the plan must not walk the table to find it.
 *       A window may read the rows it matches, up to `4 x matches` more than the plain budget, because `X-Total-Count` has to
 *       touch every one of them anyway and, for a big window, walking the id index and discarding the rows outside the window
 *       (about `50 / share` rows) is what Postgres chooses. A window that matches little gets the plain budget, so a plan
 *       that walks an agency's whole list (10,002 rows at ten times) for a window with no shifts in it fails. `listShifts`
 *       counts the window first and sorts a window of up to 1,000 shifts from its date index, to keep it so.
 *   The CSV exports (B4) page through the same list functions, 1,000 rows at a time, so each of their batch queries
 *   gets the same check with its own limit and offset. An export is allowed to take longer (`export`): it
 *   sends every matching row, by design.
 *   A deep page needs no special case: its budget grows with its `offset`, because OFFSET cannot skip rows.
 */

const SCALE = Number(process.env.VOLUME_SCALE ?? 1);
const AGENCIES = 50;
const NURSES = 2_000 * SCALE;
const SHIFTS = 12_000 * SCALE;
const CREDENTIALS = 10_000 * SCALE;
const CANCELLATIONS = 10_000 * SCALE;
const AUDIT_ROWS = 50_000 * (SCALE === 1 ? 1 : 10);
const EMAILS = 20_000 * SCALE;

// The ceilings are for a machine as fast as the one they were written on (an Apple M-series laptop). A slower
// machine gets proportionally more time, measured with a fixed, data-free reference query (see `speedFactor`),
// so a slow CI runner never fails this test for being slow. The plan check does not depend on speed.
const PAGE_CEILING_MS = 250;
const FULL_LIST_CEILING_MS = 2_000;
const EXPORT_CEILING_MS = 5_000;
const REFERENCE_MS = 45;
let slowness = 1;
/** Rows a page may look at: a page read from an index looks at about `offset + limit`; this leaves room for filters. */
const readBudget = (offset: number, limit: number) => 10 * (offset + limit) + 1_000;
const BIG_TABLES = new Set(["shifts", "audit_log", "credentials", "cancellations", "email_log"]);
// The directory (B14) reads `users`, which the other routes only join by primary key, so only its probes count it as a big table.
const BIG_TABLES_WITH_USERS = new Set([...BIG_TABLES, "users"]);

// The nurse pool is the 2 seed nurses plus `NURSES - 2` more, so the seed users own real rows.
const nurseId = (n: string) => `case when ${n} = 1 then 'nurse-1' when ${n} = 2 then 'nurse-2' else 'vol-nurse-' || ${n} end`;

async function load() {
  await seed(db as never);
  const started = performance.now();
  // The big run takes minutes, so it says where it is.
  const run = async (statement: ReturnType<typeof sql>) => {
    const result = await db.execute(statement);
    if (SCALE > 1) process.stderr.write(`volume: loaded step at ${((performance.now() - started) / 1000).toFixed(0)} s\n`);
    return result;
  };

  await run(sql`insert into users (id, email, name, role, password_hash)
    select 'vol-agency-' || i, 'agency' || i || '@volume.example', 'Volume Agency ' || i || ' Staffing', 'agency', 'x'
    from generate_series(1, ${AGENCIES}) i`);
  await run(sql`insert into users (id, email, name, role, password_hash)
    select 'vol-nurse-' || i, 'nurse' || i || '@volume.example', 'Nurse ' || i || ' Volume', 'nurse', 'x'
    from generate_series(3, ${NURSES}) i`);

  // Half the shifts are filled. Each nurse holds three filled shifts, a week apart, so the no-overlap
  // constraint passes and some are dated today (2026-11-26) or earlier. The other half are open.
  // Agencies a and b each own about 8% of the shifts, the other 50 share the rest.
  await run(sql.raw(`insert into shifts (id, agency_id, role, date, start_time, end_time, status, claimed_by, created_at)
    select 'shift-' || (3 + r),
      case when r % 12 = 0 then 'agency-a' when r % 12 = 1 then 'agency-b' else 'vol-agency-' || (r % ${AGENCIES} + 1) end,
      (array['RN', 'LPN', 'CNA'])[r % 3 + 1],
      case when r % 2 = 0 then date '2026-11-10' + (((r / 2 - 1) / ${NURSES}) * 7 + ((r / 2 - 1) % ${NURSES} + 1) % 7)
           else date '2026-10-01' + (r % 90) end,
      case when r % 2 = 0 and ((r / 2 - 1) % ${NURSES} + 1) % 4 = 0 then time '19:00' else time '07:00' end,
      case when r % 2 = 0 and ((r / 2 - 1) % ${NURSES} + 1) % 4 = 0 then time '07:00' else time '19:00' end,
      (case when r % 2 = 0 then 'filled' else 'open' end)::shift_status,
      case when r % 2 = 0 then ${nurseId(`((r / 2 - 1) % ${NURSES} + 1)`)} end,
      timestamptz '2026-09-01 00:00:00+00' + r * interval '1 minute'
    from generate_series(1, ${SHIFTS}) r`));
  await run(sql`select setval('shift_id_seq', ${SHIFTS + 3})`);

  await run(sql.raw(`insert into credentials (id, nurse_id, expires_on, status, file_name, file_type, created_at)
    select 'cred-' || (2 + i),
      case when i % 20 = 0 then 'nurse-1' when i % 20 = 1 then 'nurse-2' else 'vol-nurse-' || (3 + i % ${NURSES - 2}) end,
      date '2026-06-01' + (i % 400),
      (array['pending', 'approved', 'rejected'])[i % 3 + 1]::credential_status,
      'license-' || i || '.pdf', 'application/pdf',
      timestamptz '2026-03-01 00:00:00+00' + i * interval '1 hour'
    from generate_series(1, ${CREDENTIALS}) i`));
  await run(sql`select setval('credential_id_seq', ${CREDENTIALS + 2})`);

  // A cancellation carries its shift's agency, as the cancel route writes it.
  await run(sql.raw(`insert into cancellations (shift_id, reason, previous_nurse_id, agency_id, cancelled_by, created_at)
    select s.id,
      (array['no-show', 'advance'])[(i / 3) % 2 + 1]::cancel_reason,
      case when i % 10 = 0 then 'nurse-1' when i % 10 = 1 then 'nurse-2' else 'vol-nurse-' || (3 + i % ${NURSES - 2}) end,
      s.agency_id,
      'admin-1',
      timestamptz '2026-08-01 00:00:00+00' + i * interval '30 minutes'
    from generate_series(1, ${CANCELLATIONS}) i
    join shifts s on s.id = 'shift-' || (4 + i % ${SHIFTS})`));

  // admin-1 is 20% of the audit log, nurse-1 and agency-a 10% each, a failed login (no actor) 5%.
  await run(sql.raw(`insert into audit_log (created_at, actor_id, action, outcome, target)
    select timestamptz '2026-01-01 00:00:00+00' + i * interval '9 minutes' * ${SCALE === 1 ? 1 : 0.1},
      case when i % 10 in (0, 5) then 'admin-1' when i % 10 = 1 then 'nurse-1' when i % 10 = 2 then 'agency-a'
           when i % 20 = 3 then null when i % 2 = 0 then 'vol-agency-' || (i % ${AGENCIES} + 1)
           else 'vol-nurse-' || (3 + i % ${NURSES - 2}) end,
      (array['POST /api/shifts/shift-' || (i % ${SHIFTS}) || '/claim', 'POST /api/shifts', 'shift.post', 'credential.upload',
             'POST /api/shifts/shift-' || (i % ${SHIFTS}) || '/cancel', 'POST /api/auth/login'])[i % 6 + 1],
      (case when i % 7 = 0 then 'denied' else 'ok' end),
      case when i % 3 = 0 then 'shift-' || (i % ${SHIFTS}) end
    from generate_series(1, ${AUDIT_ROWS}) i`));

  // The email log (B8): a third of each kind, to a nurse or an agency. 90% held, 7% sent, 3% failed, so every status filter has rows.
  await run(sql.raw(`insert into email_log (recipient_id, recipient_address, kind, subject, body, shift_id, credential_id, status, reason, created_at)
    select u.id, u.email, (array['shift-claimed', 'shift-cancelled', 'credential-reviewed'])[i % 3 + 1]::email_kind,
      case i % 3 when 0 then 'You are booked: shift-' || (4 + i % ${SHIFTS}) when 1 then 'Cancelled: shift-' || (4 + i % ${SHIFTS}) else 'Your credential was approved' end,
      'Hello ' || u.name,
      case when i % 3 < 2 then 'shift-' || (4 + i % ${SHIFTS}) end,
      case when i % 3 = 2 then 'cred-' || (3 + i % ${CREDENTIALS}) end,
      (case when i % 100 < 90 then 'held' when i % 100 < 97 then 'sent' else 'failed' end)::email_status,
      case when i % 100 < 90 then 'reserved-address' end,
      timestamptz '2026-06-01 00:00:00+00' + i * interval '3 minutes'
    from generate_series(1, ${EMAILS}) i
    join users u on u.id = case when i % 20 = 0 then 'nurse-1' when i % 20 = 1 then 'agency-a' when i % 2 = 0 then 'vol-agency-' || (i % ${AGENCIES} + 1) else 'vol-nurse-' || (3 + i % ${NURSES - 2}) end`));

  // The planner must see a full database's statistics, or it would pick plans for a small one. `vacuum` also empties the
  // GIN pending lists that the bulk inserts above leave in every trigram index. Until it does, each probe of those indexes
  // is priced as a scan of the whole list and the planner prefers a Seq Scan. Autovacuum does the same in production.
  await run(sql`vacuum analyze`);
}

/** How many times slower than the reference machine this one is (at least 1): the median of a fixed query. */
async function speedFactor(): Promise<number> {
  const client = (db as unknown as { $client: { query: (text: string) => Promise<unknown> } }).$client;
  const times: number[] = [];
  for (let run = 0; run < 8; run++) {
    const start = performance.now();
    await client.query("select count(*) from generate_series(1, 300000) g where g % 7 = 0");
    times.push(performance.now() - start);
  }
  return Math.min(25, Math.max(1, median(times.slice(1)) / REFERENCE_MS));
}

// ---------------------------------------------------------------------------------------------
// Reading a plan

type PlanNode = {
  "Node Type": string;
  "Relation Name"?: string;
  "Index Name"?: string;
  "Actual Rows"?: number;
  "Actual Loops"?: number;
  "Rows Removed by Filter"?: number;
  "Rows Removed by Index Recheck"?: number;
  Plans?: PlanNode[];
};

const children = (node: PlanNode) => node.Plans ?? [];
const walk = (node: PlanNode): PlanNode[] => [node, ...children(node).flatMap(walk)];

/** Rows a scan looked at: the ones it gave plus the ones it threw away, over all its loops. */
const looked = (node: PlanNode) =>
  ((node["Actual Rows"] ?? 0) + (node["Rows Removed by Filter"] ?? 0) + (node["Rows Removed by Index Recheck"] ?? 0)) * (node["Actual Loops"] ?? 1);

/** (e) A bitmap scan driven by a trigram index. */
const isTrigramBitmap = (node: PlanNode) =>
  node["Node Type"] === "Bitmap Heap Scan" && walk(node).some((n) => n["Index Name"]?.endsWith("_trgm_idx"));

/** Rows looked at per big table. A trigram bitmap scan is not counted (e). */
function rowsLooked(plan: PlanNode, tables = BIG_TABLES): Map<string, number> {
  const totals = new Map<string, number>();
  const skip = new Set(walk(plan).filter(isTrigramBitmap).flatMap(walk));
  for (const node of walk(plan)) {
    const table = node["Relation Name"];
    if (!table || !tables.has(table) || skip.has(node)) continue;
    totals.set(table, (totals.get(table) ?? 0) + looked(node));
  }
  return totals;
}

/** One line per plan node, indented, with the rows each scan looked at, so a failure shows the plan. */
function describePlan(node: PlanNode, depth = 0): string {
  const label = [node["Node Type"], node["Relation Name"], node["Index Name"] && `[${node["Index Name"]}]`].filter(Boolean).join(" ");
  const rows = node["Relation Name"] ? `  (looked at ${looked(node)})` : "";
  return ["  ".repeat(depth) + label + rows, ...children(node).map((child) => describePlan(child, depth + 1))].join("\n");
}

type Allow = { full?: string; topN?: string; export?: string };

// ---------------------------------------------------------------------------------------------
// Running requests

type Probe = {
  name: string;
  run: () => Promise<Response>;
  /** The request path with its query string, so the check can read `offset`. */
  path: string;
  allow?: Allow;
  /** The same route as the same caller for another path (`check` asks it for the matches of `q` alone). */
  runAt?: (path: string) => Promise<Response>;
  /** Expected `X-Total-Count`, when the test knows it. */
  total?: number;
  /** The rows in the caller's scope (an agency's shifts, a nurse's credentials), for a scoped `q` (B13). Counted with a plain `count(*)`. */
  scopeRows?: number;
  /** Counts `users` as a big table too (the directory). */
  countUsers?: boolean;
  /** The rows `q` finds alone, when the route's own total leaves some out (the directory hides the people a caller may not see). */
  matches?: number;
};

/** Above this many rows in its scope, a `q` search must use the composite GIN index and may not read the scope in full. */
const SMALL_SCOPE = 2_500;

type Result = { name: string; ms: number; rows: number; queries: number; read: number; note: string };
const results: Result[] = [];

/** The budget of one recorded query, from its own `limit` and `offset` (an export sends batches of 1,000). */
function queryBudget(text: string, params: unknown[], matches = 0): number {
  const [, limit, offset] = /\blimit \$(\d+)(?: offset \$(\d+))?/i.exec(text) ?? [];
  return readBudget(offset ? Number(params[Number(offset) - 1]) : 0, limit ? Number(params[Number(limit) - 1]) : Infinity) + 4 * matches;
}

const isCount = (query: string) => /^select count\(/i.test(query.trim());
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function explain(query: string, params: unknown[]): Promise<PlanNode> {
  const client = (db as unknown as { $client: { query: (text: string, params: unknown[]) => Promise<{ rows: { "QUERY PLAN": { Plan: PlanNode }[] }[] }> } }).$client;
  const { rows } = await client.query(`explain (analyze, format json) ${query}`, params);
  return rows[0]["QUERY PLAN"][0].Plan;
}

/** Runs every request 3 times, explains the queries of the first run and returns everything that is wrong. */
async function check(requests: Probe[]): Promise<string[]> {
  const failures: string[] = [];
  for (const request of requests) {
    const times: number[] = [];
    let queries: typeof recorder.queries = [];
    let response!: Response;
    for (let attempt = 0; attempt < 3; attempt++) {
      recorder.on = attempt === 0;
      recorder.queries = [];
      const start = performance.now();
      response = await request.run();
      await response.clone().arrayBuffer();
      times.push(performance.now() - start);
      if (attempt === 0) queries = recorder.queries;
      recorder.on = false;
    }

    if (response.status !== 200) {
      failures.push(`${request.name}: answered ${response.status}`);
      continue;
    }
    const isCsv = response.headers.get("content-type")?.startsWith("text/csv");
    const list: unknown[] = isCsv
      ? (await response.text()).split("\r\n").slice(1, -1)
      : Object.values((await response.json()) as Record<string, unknown[]>).find(Array.isArray) ?? [];
    if (request.total !== undefined && Number(response.headers.get("X-Total-Count")) !== request.total) {
      failures.push(`${request.name}: X-Total-Count ${response.headers.get("X-Total-Count")}, expected ${request.total}`);
    }

    const allow: Allow = { ...request.allow };
    let read = 0;
    // (e) A `q` request may read the rows that match it: X-Total-Count has to touch every one of them anyway, so the
    // page may too. Its budget grows by 4 rows per match (one pass per branch of the search, up to three, then the row itself), and
    // its time ceiling by `matches / 10,000`. A search that matches little still gets the plain budget, so a plan
    // that walks the whole table for it fails, whatever the node types are.
    // `matches` counts the rows `q` alone finds (plus the caller's scope), because the search finds those first and the
    // other filters (`status`, `outcome`, ...) only cut them down afterwards.
    const url = new URL(`http://test${request.path}`);
    const searched = Boolean(url.searchParams.get("q"));
    let matches = 0;
    if (searched) {
      const onlyQ = await request.runAt?.(`${url.pathname}?${new URLSearchParams({ q: url.searchParams.get("q")!, limit: "1" })}`);
      matches = request.matches ?? Number((onlyQ ?? response).headers.get("X-Total-Count") ?? 0);
    }

    // (g) A window request may read the rows its window matches (the count touches them anyway).
    const windowed = Boolean(url.searchParams.get("from") || url.searchParams.get("to"));
    const windowMatches = windowed ? Number(response.headers.get("X-Total-Count") ?? 0) : 0;

    for (const { sql: text, params } of queries) {
      if (!/^select\b/i.test(text.trim())) continue; // EXPLAIN ANALYZE runs the query, so never an insert
      if (isCount(text)) continue; // (b): a count must touch every matching row
      // (f) Reading a small scope in full through its own index is bounded and cheap (about 1 ms for 2,000 rows). Above
      // SMALL_SCOPE rows the planner picks the composite GIN index by itself, and only the normal budget applies.
      const scopeBound = searched && request.scopeRows !== undefined ? Math.min(request.scopeRows, SMALL_SCOPE) : 0;
      const budget = Math.max(queryBudget(text, params, matches + windowMatches), scopeBound);
      const plan = await explain(text, params);
      const looked = rowsLooked(plan, request.countUsers ? BIG_TABLES_WITH_USERS : BIG_TABLES);
      const over = [...looked].filter(([, rows]) => rows > budget);
      read = Math.max(read, ...looked.values());
      if (over.length > 0 && !allow.full && !allow.topN) {
        failures.push(`${request.name}: looked at ${over.map(([table, rows]) => `${rows} rows of ${table}`).join(", ")}, budget ${budget}\n${describePlan(plan)}`);
      }
    }

    const ms = median(times);
    // A request that may read a whole table takes longer as the table grows.
    const ceiling =
      slowness * (allow.export ? EXPORT_CEILING_MS * SCALE : allow.full ? FULL_LIST_CEILING_MS : PAGE_CEILING_MS * (1 + matches / 10_000));
    if (ms > ceiling) failures.push(`${request.name}: median ${ms.toFixed(0)} ms is over ${ceiling} ms`);
    const note = allow.export ? "export" : allow.full ? "full list" : allow.topN ? "top-N sort" : searched ? `q: ${matches} matches` : "";
    results.push({ name: request.name, ms, rows: list.length, queries: queries.length, read, note });
  }
  return failures;
}

const get = <P>(handler: (request: globalThis.Request, context: { params: Promise<P> }) => Promise<Response>, path: string, as: SeedUser, params?: P) => ({
  path,
  run: () => call(handler as never, "GET", path, { as, params }),
  runAt: (other: string) => call(handler as never, "GET", other, { as, params }),
});

/** (g) B15: windows a screen would ask for. A day, a week, a month, a half-open range on each side, and one that holds nothing. */
const WINDOWS = [
  "from=2026-10-10&to=2026-10-10",
  "from=2026-10-10&to=2026-10-16",
  "from=2026-11-01&to=2026-11-30",
  "from=2026-11-10",
  "to=2026-10-20",
  "from=2030-01-01&to=2030-12-31",
];
/** The same, for a list that only holds shifts dated today (2026-11-26) or earlier. */
const WINDOWS_PAST = [
  "from=2026-11-10&to=2026-11-10",
  "from=2026-11-10&to=2026-11-16",
  "from=2026-11-01&to=2026-11-30",
  "from=2026-11-10",
  "to=2026-11-15",
  "from=2030-01-01&to=2030-12-31",
];
const windowRequests = (label: string, path: string, make: (query: string, name: string, allow?: Allow) => Probe, windows = WINDOWS) =>
  windows.map((window) => make(`${path}&${window}`, `${label} ${window}`));

const deep = (total: number, page = 50) => Math.max(0, Math.min(9_900, total - page));

async function countRows(table: string, where = "true"): Promise<number> {
  const { rows } = await (db as unknown as { $client: { query: (text: string) => Promise<{ rows: { n: number }[] }> } }).$client.query(
    `select count(*)::int as n from ${table} where ${where}`,
  );
  return rows[0].n;
}

/** Every `sort` value, both directions. `topN` names the fields that cannot be served by an index (d). */
const sortRequests = (
  label: string,
  path: string,
  fields: readonly string[],
  topN: Record<string, string>,
  make: (query: string, name: string, allow?: Allow) => Probe,
) =>
  fields.flatMap((field) =>
    [field, `-${field}`].map((sort) => make(`${path}&sort=${sort}`, `${label} sort=${sort}`, topN[field] ? { topN: topN[field] } : undefined)),
  );

// Loading and checking take seconds on a laptop and much longer on a slow runner, so no test gets the 5 s default.
describe("volume (B5)", { timeout: 600_000 }, () => {
  beforeAll(async () => {
    recorder.keepData = true;
    await load();
    slowness = await speedFactor();
  }, 600_000);

  afterAll(() => {
    recorder.keepData = false;
    const rows = results.map((r) => `${r.ms.toFixed(0).padStart(6)} ms  ${String(r.rows).padStart(6)} rows returned  ${String(Math.round(r.read)).padStart(7)} rows read  ${r.name}${r.note ? `  (${r.note})` : ""}`);
    const paged = results.filter((r) => !r.note.startsWith("full") && r.note !== "export");
    const slowest = [...paged].sort((a, b) => b.ms - a.ms)[0];
    console.log(
      [
        `Volume x${SCALE} (this machine is ${slowness.toFixed(1)}x the reference, so ceilings are ${(slowness * PAGE_CEILING_MS).toFixed(0)} ms paged and ${(slowness * FULL_LIST_CEILING_MS).toFixed(0)} ms full list): ${SHIFTS} shifts, ${NURSES} nurses, ${AGENCIES + 2} agencies, ${CREDENTIALS} credentials, ${CANCELLATIONS} cancellations, ${AUDIT_ROWS} audit rows, ${EMAILS} emails`,
        `${results.length} requests. Paged: median of medians ${median(paged.map((r) => r.ms)).toFixed(0)} ms, slowest ${slowest?.ms.toFixed(0)} ms (${slowest?.name}). Full lists and exports: ${results
          .filter((r) => r.note.startsWith("full") || r.note === "export")
          .map((r) => `${r.name} ${r.ms.toFixed(0)} ms`)
          .join(", ")}`,
        ...rows,
      ].join("\n"),
    );
  });

  it("loads the volume", async () => {
    expect(await countRows("shifts")).toBe(SHIFTS + 3);
    expect(await countRows("shifts", "status = 'filled'")).toBe(SHIFTS / 2 + 1);
    expect(await countRows("audit_log")).toBe(AUDIT_ROWS);
    expect(await countRows("credentials")).toBe(CREDENTIALS + 2);
    expect(await countRows("cancellations")).toBe(CANCELLATIONS);
    expect(await countRows("email_log")).toBe(EMAILS);
    expect(await countRows("users", "role = 'nurse'")).toBe(NURSES);
    expect(await countRows("users", "role = 'agency'")).toBe(AGENCIES + 2);
    expect(await countRows("shifts", "status = 'filled' and date <= '2026-11-26'")).toBeGreaterThan(SHIFTS / 4);
  });

  it("shifts: GET /api/shifts", async () => {
    const total = SHIFTS + 3;
    const make = (as: SeedUser) => (query: string, name: string, allow?: Allow): Probe => ({
      name: `${name} as ${as}`,
      ...get(shiftList, `/api/shifts?${query}`, as),
      allow,
    });
    const requests: Probe[] = [];

    // (a) The spec's list, with no parameters, must return every shift.
    for (const as of ["admin-1", "agency-a", "nurse-1"] as const) {
      requests.push({ name: `GET /api/shifts (spec, every shift) as ${as}`, ...get(shiftList, "/api/shifts", as), allow: { full: "the spec lists every shift" }, total });
    }
    for (const as of ["admin-1", "agency-a", "nurse-1"] as const) {
      const at = make(as);
      requests.push(
        at("limit=50", "shifts page 1"),
        at(`limit=50&offset=${deep(total)}`, "shifts deep page"),
        at(`limit=50&offset=${total - 50}`, "shifts last page"),
      );
    }
    const admin = make("admin-1");
    const topN = { role: "no index on the role", agencyName: "the agency name is in another table", status: "an enum cast to text" };
    requests.push(
      admin("limit=50&status=open", "shifts status=open"),
      admin("limit=50&status=filled", "shifts status=filled"),
      admin(`limit=50&status=open&offset=${deep(SHIFTS / 2)}`, "shifts status=open deep"),
      admin(`limit=50&status=filled&offset=${deep(SHIFTS / 2)}`, "shifts status=filled deep"),
      admin("limit=50&claimedBy=nurse-1", "shifts claimedBy=nurse-1"),
      admin("limit=50&claimedBy=nurse-1&status=filled", "shifts claimedBy+status"),
      admin("limit=50&claimedBy=nurse-1&q=lpn", "shifts claimedBy=nurse-1 q=lpn (B13)"),
      admin("limit=50&claimedBy=nurse-1&q=zzzz", "shifts claimedBy=nurse-1 q=zzzz"),
      admin("limit=50&claimedBy=vol-nurse-77", "shifts claimedBy=vol-nurse-77"),
      // (e) q: the trigram indexes.
      admin("limit=50&q=shift-777", "shifts q=shift-777"),
      admin("limit=50&q=lpn", "shifts q=lpn (role)"),
      admin("limit=50&q=Volume Agency 7", "shifts q=agency name"),
      admin("limit=50&q=metro", "shifts q=metro (seed agency)"),
      admin("limit=50&q=zzzz", "shifts q=zzzz (no match)"),
      // F20: the admin's search also finds the nurse who holds a shift, through `shifts_claimed_by_agency_idx`.
      admin("limit=50&q=Nurse 77 Volume", "shifts q=nurse name (F20)"),
      admin("limit=50&q=Nurse 1", "shifts q=Nurse 1 (many nurses, F20)"),
      // F20: the role filter, from `shifts_role_date_order_idx` in date order, or alongside the default order.
      admin("limit=50&status=open&role=rn&sort=date", "shifts status=open role=rn sort=date (F20)"),
      admin(`limit=50&status=open&role=rn&sort=date&offset=${deep(SHIFTS / 6)}`, "shifts open rn date deep (F20)"),
      admin("limit=50&role=lpn", "shifts role=lpn (F20)"),
      admin("limit=50&role=icu", "shifts role=icu (rare, F20)"),
      admin("limit=50&status=open&role=cna&from=2026-10-10&to=2026-10-16", "shifts role+window (F20)"),
      admin(`limit=50&q=shift&offset=${deep(total)}`, "shifts q=shift deep"),
      admin("limit=50&q=lpn&status=open", "shifts q+status"),
      ...sortRequests("shifts", "limit=50", SHIFT_SORT_FIELDS, topN, admin),
      ...sortRequests("shifts", `limit=50&offset=${deep(total)}`, ["id", "date"], {}, (query, name) => admin(query, `${name} deep`)),
      // (g) B15: a date window, alone and with every other kind of filter.
      ...windowRequests("shifts", "limit=50", admin),
      admin(`limit=50&from=2026-10-01&offset=${deep(total)}`, "shifts from=2026-10-01 (every date) deep"),
      admin("limit=50&from=2026-10-10&to=2026-10-16&status=open", "shifts window+status=open"),
      admin("limit=50&from=2026-11-10&to=2026-11-16&status=filled", "shifts window+status=filled"),
      admin("limit=50&from=2026-11-10&to=2026-11-16&claimedBy=nurse-1", "shifts window+claimedBy"),
      admin("limit=50&from=2026-10-10&to=2026-10-16&q=lpn", "shifts window+q=lpn"),
      admin("limit=50&from=2026-10-10&to=2026-10-16&q=zzzz", "shifts window+q=zzzz (no match)"),
      ...sortRequests("shifts week window", "limit=50&from=2026-10-10&to=2026-10-16", SHIFT_SORT_FIELDS, topN, admin),
      ...["nurse-1", "agency-a"].map((as) => make(as as SeedUser)("limit=50&from=2026-10-10&to=2026-10-16", "shifts window")),
    );
    expect(await check(requests)).toEqual([]);
  });

  it("agency shifts: GET /api/agencies/:agencyId/shifts", async () => {
    const agencyTotal = await countRows("shifts", "agency_id = 'agency-a'");
    const rare = "vol-agency-7";
    const scopeRows = { "agency-a": agencyTotal, [rare]: await countRows("shifts", `agency_id = '${rare}'`) };
    const make = (as: SeedUser, agencyId: keyof typeof scopeRows) => (query: string, name: string, allow?: Allow): Probe => ({
      name: `${name} (${agencyId}) as ${as}`,
      ...get(agencyShifts, `/api/agencies/${agencyId}/shifts?${query}`, as, { agencyId }),
      allow,
      scopeRows: scopeRows[agencyId],
    });
    const requests: Probe[] = [];
    // The spec's agency list has no paging either: it answers every shift of one agency.
    requests.push({
      name: "GET /api/agencies/agency-a/shifts (spec, every shift of the agency) as agency-a",
      ...get(agencyShifts, "/api/agencies/agency-a/shifts", "agency-a", { agencyId: "agency-a" }),
      allow: { full: "the spec lists every shift of the agency" },
      total: agencyTotal,
    });
    for (const [as, agencyId] of [["agency-a", "agency-a"], ["admin-1", "agency-a"], ["admin-1", rare]] as const) {
      const at = make(as, agencyId);
      requests.push(
        at("limit=50", "agency shifts page 1"),
        at(`limit=50&offset=${deep(agencyTotal)}`, "agency shifts deep page"),
        at("limit=50&status=open", "agency shifts status=open"),
        at("limit=50&status=filled", "agency shifts status=filled"),
        at("limit=50&q=lpn", "agency shifts q=lpn"),
        // B13: text that a third of all shifts match, in an agency that has none of it: 0 rows, and none of the others read.
        at("limit=50&q=cna", "agency shifts q=cna (zero rows in the agency)"),
        at("limit=50&q=zzzz", "agency shifts q=zzzz (no match)"),
        at("limit=50&q=shift-77", "agency shifts q=shift-77"),
        // F20: inside its own list an agency finds a shift by its nurse's name.
        at("limit=50&q=Nurse 77 Volume", "agency shifts q=nurse name (F20)"),
      );
    }
    const at = make("agency-a", "agency-a");
    const topN = { role: "no index on the role", agencyName: "the agency name is in another table", status: "an enum cast to text" };
    requests.push(...sortRequests("agency shifts", "limit=50", SHIFT_SORT_FIELDS, topN, at));
    // (g) B15: a date window inside one agency, for a big one and a small one.
    for (const [as, agencyId] of [["agency-a", "agency-a"], ["admin-1", rare]] as const) {
      const inAgency = make(as, agencyId);
      requests.push(
        ...windowRequests("agency shifts", "limit=50", inAgency),
        inAgency("limit=50&from=2026-10-10&to=2026-10-16&status=open", "agency shifts window+status=open"),
        inAgency("limit=50&from=2026-10-10&to=2026-10-16&q=lpn", "agency shifts window+q=lpn"),
        inAgency("limit=50&from=2026-10-10&to=2026-10-16&q=zzzz", "agency shifts window+q=zzzz (no match)"),
        ...sortRequests("agency shifts week window", "limit=50&from=2026-10-10&to=2026-10-16", ["id", "date"], {}, inAgency),
      );
    }
    expect(await check(requests)).toEqual([]);
  });

  it("audit log: GET /api/audit-log", async () => {
    const make = (query: string, name: string, allow?: Allow): Probe => ({ name: `${name} as admin-1`, ...get(auditLogList, `/api/audit-log?${query}`, "admin-1"), allow });
    const total = AUDIT_ROWS;
    const adminRows = await countRows("audit_log", "actor_id = 'admin-1'");
    const topN = { action: "no index on the action", actorName: "the actor name is in another table" };
    const requests: Probe[] = [
      { ...make("", "audit page 1 (default 50)"), total },
      make("limit=100", "audit limit=100"),
      make(`limit=50&offset=${deep(total)}`, "audit deep page"),
      make(`limit=50&offset=${total - 50}`, "audit last page"),
      make("limit=50&actorId=admin-1", "audit actorId=admin-1"),
      make(`limit=50&actorId=admin-1&offset=${deep(adminRows)}`, "audit actorId=admin-1 deep"),
      make("limit=50&actorId=vol-nurse-77", "audit actorId=rare"),
      make("limit=50&outcome=denied", "audit outcome=denied"),
      make("limit=50&outcome=ok", "audit outcome=ok"),
      make(`limit=50&outcome=denied&offset=${deep(Math.floor(total / 7))}`, "audit outcome=denied deep"),
      make("limit=50&actorId=admin-1&outcome=denied", "audit actorId+outcome"),
      make("limit=50&q=claim", "audit q=claim (action)"),
      make("limit=50&q=shift-77", "audit q=shift-77 (target)"),
      make("limit=50&q=Alex", "audit q=Alex (actor name)"),
      make("limit=50&q=zzzz", "audit q=zzzz (no match)"),
      make(`limit=50&q=shift&offset=${deep(total)}`, "audit q=shift deep"),
      make("limit=50&q=claim&outcome=denied&actorId=admin-1", "audit q+filters"),
      // F20: one exact action, from `audit_log_action_idx`, alone, deep and with the outcome; and the grouped counts.
      make("limit=50&action=shift.post", "audit action=shift.post (F20)"),
      make(`limit=50&action=shift.post&offset=${deep(Math.floor(total / 6))}`, "audit action deep (F20)"),
      make("limit=50&action=shift.post&outcome=denied", "audit action+outcome (F20)"),
      make("limit=50&action=nothing.like.this", "audit action rare (F20)"),
      make("limit=10&includeCounts=1", "audit includeCounts (F20)"),
      make("limit=10&includeCounts=1&outcome=denied&q=claim", "audit includeCounts+q (F20)"),
      ...sortRequests("audit", "limit=50", AUDIT_SORT_FIELDS, topN, make),
      ...sortRequests("audit", `limit=50&offset=${deep(total)}`, ["createdAt"], {}, (query, name) => make(query, `${name} deep`)),
      ...sortRequests("audit", "limit=50&actorId=admin-1", ["createdAt"], {}, (query, name) => make(query, `${name} actorId=admin-1`)),
    ];
    expect(await check(requests)).toEqual([]);
  });

  it("credentials: GET /api/credentials", async () => {
    const total = CREDENTIALS + 2;
    const nurseTotal = await countRows("credentials", "nurse_id = 'nurse-1'");
    const make = (as: SeedUser) => (query: string, name: string, allow?: Allow): Probe => ({
      name: `${name} as ${as}`,
      ...get(credentialList, `/api/credentials?${query}`, as),
      allow,
      scopeRows: as === "nurse-1" ? nurseTotal : undefined,
    });
    const admin = make("admin-1");
    const nurse = make("nurse-1");
    const topN = { nurseName: "the nurse name is in another table", status: "an enum cast to text", expiresOn: "no index on the expiry date" };
    const requests: Probe[] = [
      { ...admin("", "credentials page 1 (default 50)"), total },
      admin(`limit=50&offset=${deep(total)}`, "credentials deep page"),
      admin("limit=50&status=pending", "credentials status=pending"),
      admin("limit=50&status=approved", "credentials status=approved"),
      admin("limit=50&status=rejected", "credentials status=rejected"),
      admin(`limit=50&status=pending&offset=${deep(Math.floor(total / 3))}`, "credentials status=pending deep"),
      admin("limit=50&nurseId=nurse-1", "credentials nurseId=nurse-1"),
      admin("limit=50&nurseId=vol-nurse-77", "credentials nurseId=rare"),
      admin("limit=50&nurseId=nurse-1&status=approved", "credentials nurseId+status"),
      admin("limit=50&q=license-77", "credentials q=license-77 (file name)"),
      admin("limit=50&q=Nurse 77", "credentials q=Nurse 77 (nurse name)"),
      admin("limit=50&q=maria", "credentials q=maria (seed nurse)"),
      admin("limit=50&q=zzzz", "credentials q=zzzz (no match)"),
      admin(`limit=50&q=license&offset=${deep(total)}`, "credentials q=license deep"),
      // F20: the review inbox opens oldest first (FIFO) from `credentials_status_order_idx`, at any depth, with its counts.
      admin("limit=50&status=pending&sort=createdAt", "credentials pending oldest first (F20)"),
      admin(`limit=50&status=pending&sort=createdAt&offset=${deep(Math.floor(total / 3))}`, "credentials pending oldest first deep (F20)"),
      admin("limit=10&status=pending&sort=createdAt&includeCounts=1", "credentials includeCounts (F20)"),
      admin("limit=10&status=pending&includeCounts=1&q=license-7", "credentials includeCounts+q (F20)"),
      ...sortRequests("credentials", "limit=50", CREDENTIAL_SORT_FIELDS, topN, admin),
      ...sortRequests("credentials", `limit=50&offset=${deep(total)}`, ["createdAt"], {}, (query, name) => admin(query, `${name} deep`)),
      nurse("", "credentials own, page 1"),
      nurse(`limit=50&offset=${deep(nurseTotal)}`, "credentials own, deep page"),
      nurse("limit=50&q=license-2", "credentials own, q=license-2"),
      nurse("limit=50&q=zzzz", "credentials own, q=zzzz (no match)"),
      nurse("limit=50&q=maria", "credentials own, q=maria (own name)"),
      nurse("limit=50&q=nurse-2", "credentials own, q=nurse-2 (another nurse's id)"),
      nurse("limit=50&sort=-createdAt", "credentials own, sort=-createdAt"),
      nurse("limit=50&sort=expiresOn", "credentials own, sort=expiresOn", { topN: "no index on the expiry date" }),
      // F20: the nurse's standing line, one request: the latest approved credential and the pending count.
      nurse("limit=1&status=approved&sort=-expiresOn&includeCounts=1", "credentials own standing (F20)", { topN: "no index on the expiry date" }),
    ];
    expect(await check(requests)).toEqual([]);
  });

  it("cancellations: GET /api/cancellations", async () => {
    const total = CANCELLATIONS;
    const scopeRows: Partial<Record<SeedUser, number>> = {
      "agency-a": await countRows("cancellations", "agency_id = 'agency-a'"),
      "nurse-1": await countRows("cancellations", "previous_nurse_id = 'nurse-1'"),
    };
    const make = (as: SeedUser) => (query: string, name: string, allow?: Allow): Probe => ({
      name: `${name} as ${as}`,
      ...get(cancellationList, `/api/cancellations?${query}`, as),
      allow,
      scopeRows: scopeRows[as],
    });
    const topN = { shiftId: "the shift id is a text expression", reason: "an enum cast to text" };
    const requests: Probe[] = [];
    for (const as of ["admin-1", "agency-a", "nurse-1"] as const) {
      const at = make(as);
      requests.push(
        at("", "cancellations page 1 (default 50)"),
        at("limit=50&offset=" + deep(as === "admin-1" ? total : 100), "cancellations deep page"),
        at("limit=50&reason=no-show", "cancellations reason=no-show"),
        at("limit=50&reason=advance", "cancellations reason=advance"),
        at("limit=50&shiftId=shift-77", "cancellations shiftId=shift-77"),
        at("limit=50&q=shift-77", "cancellations q=shift-77"),
        at("limit=50&q=maria", "cancellations q=maria (nurse name)"),
        at("limit=50&q=zzzz", "cancellations q=zzzz (no match)"),
      );
    }
    const admin = make("admin-1");
    requests.push(
      { ...admin("limit=50", "cancellations total"), total },
      admin(`limit=50&reason=no-show&offset=${deep(total / 2)}`, "cancellations reason=no-show deep"),
      admin("limit=50&reason=advance&q=shift", "cancellations reason+q"),
      // F20: the admin's record pages, one nurse's or one agency's, from their own indexes; and the grouped counts.
      admin("limit=50&nurseId=nurse-1", "cancellations nurseId=nurse-1 (F20)"),
      admin("limit=50&nurseId=vol-nurse-77", "cancellations nurseId=rare (F20)"),
      admin("limit=50&agencyId=agency-a", "cancellations agencyId=agency-a (F20)"),
      admin("limit=50&agencyId=vol-agency-7&reason=no-show", "cancellations agencyId+reason (F20)"),
      admin("limit=10&includeCounts=1", "cancellations includeCounts (F20)"),
      make("agency-a")("limit=10&includeCounts=1&reason=advance", "cancellations includeCounts (F20)"),
      ...sortRequests("cancellations", "limit=50", CANCELLATION_SORT_FIELDS, topN, admin),
      ...sortRequests("cancellations", "limit=50", CANCELLATION_SORT_FIELDS, topN, make("agency-a")),
      ...sortRequests("cancellations", `limit=50&offset=${deep(total)}`, ["createdAt"], {}, (query, name) => admin(query, `${name} deep`)),
    );
    expect(await check(requests)).toEqual([]);
  });

  it("emails: GET /api/emails", async () => {
    const total = EMAILS;
    const admin = (query: string, name: string, allow?: Allow): Probe => ({ name: `${name} as admin-1`, ...get(emailList, `/api/emails?${query}`, "admin-1"), allow });
    const topN = { kind: "an enum cast to text", status: "an enum cast to text", subject: "no index on the subject (a trigram index cannot order)", recipientName: "the recipient's name is in another table" };
    const requests: Probe[] = [
      { ...admin("", "emails page 1 (default 50)"), total },
      admin(`limit=50&offset=${deep(total)}`, "emails deep page"),
      admin("limit=50&kind=shift-claimed", "emails kind=shift-claimed"),
      admin(`limit=50&kind=credential-reviewed&offset=${deep(Math.floor(total / 3))}`, "emails kind deep"),
      admin("limit=50&status=held", "emails status=held"),
      admin("limit=50&status=failed", "emails status=failed"),
      admin(`limit=50&status=sent&offset=${deep(Math.floor(total / 15))}`, "emails status=sent deep"),
      admin("limit=50&kind=shift-cancelled&status=held", "emails kind+status"),
      admin("limit=50&q=shift-777", "emails q=shift-777 (subject)"),
      admin("limit=50&q=vol-nurse-77", "emails q=vol-nurse-77 (address)"),
      admin("limit=50&q=Nurse 77", "emails q=Nurse 77 (recipient name)"),
      admin("limit=50&q=maria", "emails q=maria (seed nurse)"),
      admin("limit=50&q=zzzz", "emails q=zzzz (no match)"),
      admin(`limit=50&q=cancelled&offset=${deep(total)}`, "emails q=cancelled deep"),
      admin("limit=50&q=cancelled&kind=shift-cancelled&status=held", "emails q+kind+status"),
      admin("limit=10&includeCounts=1", "emails includeCounts (F20)"),
      admin("limit=10&includeCounts=1&status=sent&kind=shift-claimed", "emails includeCounts+status (F20)"),
      ...sortRequests("emails", "limit=50", EMAIL_SORT_FIELDS, topN, admin),
      ...sortRequests("emails", `limit=50&offset=${deep(total)}`, ["createdAt"], {}, (query, name) => admin(query, `${name} deep`)),
    ];
    expect(await check(requests)).toEqual([]);
  });

  it("timesheets: GET /api/timesheets", async () => {
    const total = await countRows("shifts", "status = 'filled' and date <= '2026-11-26'");
    // The search is scoped by the caller's agency or nurse on `shifts`, whatever the other filters leave.
    const scopeRows: Partial<Record<SeedUser, number>> = {
      "agency-a": await countRows("shifts", "agency_id = 'agency-a'"),
      "nurse-1": await countRows("shifts", "claimed_by = 'nurse-1'"),
    };
    const make = (as: SeedUser) => (query: string, name: string, allow?: Allow): Probe => ({
      name: `${name} as ${as}`,
      ...get(timesheetList, `/api/timesheets?${query}`, as),
      allow,
      scopeRows: scopeRows[as],
    });
    const topN = { hours: "hours is computed from the shift times", nurseName: "the nurse name is in another table", agencyName: "the agency name is in another table" };
    const requests: Probe[] = [];
    for (const as of ["admin-1", "agency-a", "nurse-1"] as const) {
      const at = make(as);
      requests.push(
        at("", "timesheets page 1 (default 50)"),
        at(`limit=50&offset=${deep(as === "admin-1" ? total : 300)}`, "timesheets deep page"),
        at("limit=50&q=lpn", "timesheets q=lpn"),
        at("limit=50&q=shift-77", "timesheets q=shift-77"),
        at("limit=50&q=Nurse 77", "timesheets q=Nurse 77 (nurse name)"),
        at("limit=50&q=zzzz", "timesheets q=zzzz (no match)"),
        ...sortRequests("timesheets", "limit=50", TIMESHEET_SORT_FIELDS, topN, at),
      );
    }
    const admin = make("admin-1");
    requests.push(
      { ...admin("limit=50", "timesheets total"), total },
      admin("limit=50&nurseId=nurse-1", "timesheets nurseId=nurse-1"),
      admin("limit=50&nurseId=vol-nurse-77", "timesheets nurseId=rare"),
      admin("limit=50&agencyId=agency-a", "timesheets agencyId=agency-a"),
      admin("limit=50&agencyId=vol-agency-7", "timesheets agencyId=rare"),
      admin("limit=50&agencyId=agency-a&nurseId=nurse-1", "timesheets agencyId+nurseId"),
      admin(`limit=50&q=shift&offset=${deep(total)}`, "timesheets q=shift deep"),
      ...sortRequests("timesheets", `limit=50&offset=${deep(total)}`, ["date"], {}, (query, name) => admin(query, `${name} deep`)),
      // (g) B15: a date window inside "dated today or earlier", alone and with the other filters.
      ...windowRequests("timesheets", "limit=50", admin, WINDOWS_PAST),
      admin("limit=50&from=2026-11-27", "timesheets from=tomorrow (nothing)"),
      admin("limit=50&from=2026-11-10&to=2026-11-16&nurseId=nurse-1", "timesheets window+nurseId"),
      admin("limit=50&from=2026-11-10&to=2026-11-16&agencyId=agency-a", "timesheets window+agencyId"),
      admin("limit=50&from=2026-11-10&to=2026-11-16&q=lpn", "timesheets window+q=lpn"),
      admin("limit=50&from=2026-11-10&to=2026-11-16&q=zzzz", "timesheets window+q=zzzz (no match)"),
      ...sortRequests("timesheets week window", "limit=50&from=2026-11-10&to=2026-11-16", TIMESHEET_SORT_FIELDS, topN, admin),
      ...["nurse-1", "agency-a"].map((as) => make(as as SeedUser)("limit=50&from=2026-11-10&to=2026-11-16", "timesheets window")),
    );
    expect(await check(requests)).toEqual([]);
  });

  it("one-record routes (B14): GET /api/shifts/:id and GET /api/directory, and the analytics switch (I7)", async () => {
    const requests: Probe[] = [];
    // I7: a person's "Don't measure my use" switch is one column of their own users row, read and written by primary key. With
    // 12,000 users in the table (the roster below makes it so), a plan that reads more than the row fails, as it would with a Seq Scan.
    for (const as of ["nurse-1", "agency-a", "admin-1"] as const) {
      requests.push({ name: `analytics switch (GET) as ${as}`, ...get(myAnalytics, "/api/me/analytics", as), countUsers: true });
    }
    requests.push({
      name: "analytics switch (PUT) as nurse-1",
      path: "/api/me/analytics",
      run: () => call(setMyAnalytics as never, "PUT", "/api/me/analytics", { as: "nurse-1", body: { optOut: true } }),
    });
    for (const [as, id] of [["nurse-1", "shift-777"], ["agency-a", "shift-3"], ["admin-1", `shift-${SHIFTS}`]] as const) {
      requests.push({ name: `shift by id (${id}) as ${as}`, ...get(shiftById, `/api/shifts/${id}`, as, { id }) });
    }

    // The roster outgrows the nurses above: 10,000 more people who hold no shifts, so the name search runs on a table big enough
    // for the planner to prefer its trigram index to reading it. Nothing else reads them, so the other tests do not change.
    const ROSTER = 10_000;
    await db.execute(sql`insert into users (id, email, name, role, password_hash)
      select 'roster-' || i, 'roster' || i || '@volume.example', 'Roster Person ' || i || ' Clinical', 'nurse', 'x'
      from generate_series(1, ${ROSTER}) i`);
    await db.execute(sql`vacuum analyze users`);

    // The visible set of an agency is the nurses who hold or held its shifts, so test the biggest ones (a and b own about 8% of
    // the shifts each) and a small one. Every caller also asks by id for 100 people it can and cannot see.
    const hundred = Array.from({ length: 100 }, (_, i) => (i % 20 === 0 ? "admin-1" : i % 10 === 0 ? `vol-agency-${i / 10}` : `vol-nurse-${i * 7 + 3}`)).join(",");
    const visibleToA = await countRows("users u", "u.role = 'nurse' and (exists (select 1 from shifts s where s.claimed_by = u.id and s.agency_id = 'agency-a') or exists (select 1 from cancellations c where c.previous_nurse_id = u.id and c.agency_id = 'agency-a'))");
    expect(await countRows("users", "role = 'nurse'")).toBe(NURSES + ROSTER);
    expect(visibleToA).toBeGreaterThan(300); // a large visible set, not the whole roster

    // `matches` is what the name search finds before the caller's visibility cuts it down: the probes run for each of those.
    // F20: `q` also matches the id, and for the admin the email.
    const named = (like: string, as: SeedUser) =>
      countRows("users", `name ilike '%${like}%' or id ilike '%${like}%'${as === "admin-1" ? ` or email ilike '%${like}%'` : ""}`);
    const make = (as: SeedUser) => async (query: string, name: string, like?: string, total?: number): Promise<Probe> => ({
      name: `${name} as ${as}`,
      ...get(directoryList, `/api/directory?${query}`, as),
      total,
      countUsers: true,
      matches: like === undefined ? undefined : await named(like, as),
    });
    for (const as of ["admin-1", "agency-a", "agency-b", "nurse-1"] as const) {
      const at = make(as);
      requests.push(
        await at(`ids=${hundred}`, "directory 100 ids"),
        await at("ids=nurse-1", "directory 1 id"),
        await at("q=Nurse 77", "directory q=Nurse 77", "Nurse 77"),
        await at("q=Volume", "directory q=Volume (every volume person)", "Volume"),
        await at(`q=Volume&limit=50&offset=${deep(NURSES)}`, "directory q=Volume deep", "Volume"),
        await at("q=Volume&role=nurse", "directory q+role=nurse", "Volume"),
        await at("q=Staffing", "directory q=Staffing (agencies)", "Staffing"),
        await at("q=maria", "directory q=maria (seed nurse)", "maria"),
        await at("q=zzzz", "directory q=zzzz (no match)", "zzzz"),
        // 10,000 matches, and none of them visible to a caller who can only see agencies and the nurses of its own shifts.
        await at("q=Roster", "directory q=Roster (10,000 matches)", "Roster"),
        await at("q=Roster Person 7777", "directory q=Roster Person 7777", "Roster Person 7777"),
      );
    }
    // The biggest answer, to name the volume: the admin sees the whole roster.
    requests.push(await make("admin-1")("q=Roster&limit=50", "directory admin q=Roster (whole roster)", "Roster", ROSTER));
    requests.push(await make("admin-1")(`q=Roster&limit=50&offset=${ROSTER - 50}`, "directory admin q=Roster last page", "Roster", ROSTER));
    // F20: the admin's People list browses every person by name, all or one role, from `users_name_order_idx` and
    // `users_role_name_order_idx`, at any depth; and finds a person by id or by email.
    const people = NURSES + ROSTER + AGENCIES + 3;
    const admin = make("admin-1");
    requests.push(
      await admin("browse=1&limit=50", "directory browse (F20)", undefined, people),
      await admin(`browse=1&limit=50&offset=${people - 50}`, "directory browse last page (F20)", undefined, people),
      await admin("browse=1&role=agency&limit=50", "directory browse role=agency (F20)", undefined, AGENCIES + 2),
      await admin(`browse=1&role=nurse&limit=50&offset=${deep(NURSES + ROSTER)}`, "directory browse role=nurse deep (F20)"),
      await admin("q=vol-nurse-77&limit=6", "directory q=id (F20)", "vol-nurse-77"),
      await admin("q=nurse77@volume&limit=6", "directory q=email (F20)", "nurse77@volume"),
    );
    expect(await check(requests)).toEqual([]);
  });

  // Last, because each export writes an audit row, which would change the totals the tests above expect.
  it("exports: GET /api/audit-log/export and GET /api/timesheets/export", async () => {
    const allow = { export: "an export sends every matching row, in batches of 1,000" };
    const requests: Probe[] = [
      { name: "audit export actorId=admin-1 as admin-1", ...get(auditExport, "/api/audit-log/export?actorId=admin-1", "admin-1"), allow },
      { name: "audit export outcome=denied sort=-createdAt as admin-1", ...get(auditExport, "/api/audit-log/export?outcome=denied&sort=-createdAt", "admin-1"), allow },
      { name: "audit export actorId=rare as admin-1", ...get(auditExport, "/api/audit-log/export?actorId=vol-nurse-77", "admin-1"), allow },
      // F20: the default order pages by keyset, so every batch, however deep, reads only its own rows.
      { name: "audit export everything (keyset, F20) as admin-1", ...get(auditExport, "/api/audit-log/export", "admin-1"), allow },
      { name: "audit export action=shift.post (keyset, F20) as admin-1", ...get(auditExport, "/api/audit-log/export?action=shift.post", "admin-1"), allow },
      { name: "timesheets export as admin-1", ...get(timesheetExport, "/api/timesheets/export", "admin-1"), allow },
      { name: "timesheets export as agency-a", ...get(timesheetExport, "/api/timesheets/export", "agency-a"), allow },
      { name: "timesheets export as nurse-1", ...get(timesheetExport, "/api/timesheets/export", "nurse-1"), allow },
      { name: "timesheets export window as admin-1", ...get(timesheetExport, "/api/timesheets/export?from=2026-11-10&to=2026-11-16", "admin-1"), allow },
      { name: "timesheets export from only as nurse-1", ...get(timesheetExport, "/api/timesheets/export?from=2026-11-20", "nurse-1"), allow },
      { name: "timesheets export nurseId=rare as admin-1", ...get(timesheetExport, "/api/timesheets/export?nurseId=vol-nurse-77", "admin-1"), allow },
    ];
    expect(await check(requests)).toEqual([]);
  });

  it("counts: GET /api/shifts/counts and /api/agencies/:agencyId/shifts/counts", async () => {
    const requests: Probe[] = [];
    for (const as of ["admin-1", "agency-a", "nurse-1"] as const) {
      requests.push({ name: `shift counts as ${as}`, ...get(shiftCounts, "/api/shifts/counts", as) });
    }
    for (const [as, agencyId] of [["agency-a", "agency-a"], ["admin-1", "agency-a"], ["admin-1", "vol-agency-7"]] as const) {
      requests.push({
        name: `agency counts (${agencyId}) as ${as}`,
        ...get(agencyCounts, `/api/agencies/${agencyId}/shifts/counts`, as, { agencyId }),
      });
    }
    // (g) B15: the same counts over a date window.
    for (const window of ["from=2026-10-10&to=2026-10-16", "from=2026-11-01", "to=2026-10-31", "from=2026-12-01&to=2026-12-01"]) {
      requests.push(
        { name: `shift counts ${window} as admin-1`, ...get(shiftCounts, `/api/shifts/counts?${window}`, "admin-1") },
        {
          name: `agency counts (agency-a) ${window} as agency-a`,
          ...get(agencyCounts, `/api/agencies/agency-a/shifts/counts?${window}`, "agency-a", { agencyId: "agency-a" }),
        },
      );
    }
    expect(await check(requests)).toEqual([]);
  });
});
