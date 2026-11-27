// Usage: pnpm exec tsx scripts/volume-check.mts http://localhost:3000     (task F7)
// Checks a running app (the production build, `pnpm build && pnpm start`) that sits on the volume database (`pnpm db:volume`):
//   1. Routes: every list, count, search, sort, window, deep page, one-record route, directory and both CSV exports, as the
//      admin, a big agency, a small agency, the heavy nurse and an ordinary nurse. Each request runs 3 times; it reports
//      the median and slowest time, the status, `X-Total-Count`, the rows and the bytes. It fails an answer that is not 200, or
//      a list that is not bounded (more than 100 rows when `limit` is 100 at most). The two spec lists with no `limit` are
//      the one allowed exception: the spec says they list every shift.
//   2. Screens: each page in headless Chromium as the roles that may open it. It waits for every list to say "Showing X of N", reads
//      those numbers, and fails when N differs from the `X-Total-Count` of the request behind it, when a list puts more than 100
//      rows on the screen or when a page asks for more than 100 rows of anything. It times the quick jump too.
// It only reads and writes what a person using the screens does (sign-ins, the exports' audit rows). It refuses any address that is
// not this machine.
import { chromium, type Page, type Response } from "@playwright/test";
import { smokeTargetError } from "./guard";

const target = smokeTargetError(process.argv.slice(2).filter((arg) => !arg.startsWith("--")));
if ("error" in target) {
  console.error(target.error);
  process.exit(1);
}
const BASE = target.base;
const PASSWORD = "Trial2026!";
const failures: string[] = [];
const fail = (message: string) => void failures.push(message);

const PEOPLE = {
  admin: "alex.kim@example.com",
  agencyA: "admin@sunrisehealth.example",
  agency3: "agency3@volume.example",
  nurse1: "maria.lopez@example.com",
  nurse5: "nurse5@volume.example",
} as const;
type Who = keyof typeof PEOPLE;

async function login(who: Who): Promise<string> {
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: PEOPLE[who], password: PASSWORD }),
  });
  if (!response.ok) throw new Error(`login as ${who}: ${response.status}`);
  return ((await response.json()) as { token: string }).token;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const fixed = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));

// ---------------------------------------------------------------------------------------------
// 1. Routes

type Probe = { who: Who; name: string; path: string; /** The spec's lists with no limit, and the CSV files: every row, by design. */ unbounded?: "spec" | "csv" };
const row = (who: Who, name: string, path: string, unbounded?: Probe["unbounded"]): Probe => ({ who, name, path, unbounded });

const WEEK = "from=2026-11-23&to=2026-11-29";
const MONTH = "from=2026-11-01&to=2026-11-30";

const probes: Probe[] = [
  // Admin page
  row("admin", "me", "/api/me"),
  row("admin", "shifts: first page, date desc (the admin page)", "/api/shifts?sort=-date&limit=25"),
  row("admin", "shifts: deep offset 49,975, date desc", "/api/shifts?sort=-date&limit=25&offset=49975"),
  row("admin", "shifts: default order, deep offset 45,000", "/api/shifts?limit=25&offset=45000"),
  row("admin", "shifts: status=open, date", "/api/shifts?status=open&sort=date&limit=25"),
  row("admin", "shifts: status=filled, deep offset 20,000", "/api/shifts?status=filled&sort=-date&limit=25&offset=20000"),
  row("admin", "shifts: q=lpn", "/api/shifts?q=lpn&sort=-date&limit=25"),
  row("admin", "shifts: q=Volume Agency 7 (agency name)", "/api/shifts?q=Volume%20Agency%207&sort=-date&limit=25"),
  row("admin", "shifts: q=shift-4 (id, matches thousands)", "/api/shifts?q=shift-4&sort=-date&limit=25"),
  row("admin", "shifts: q matches nothing", "/api/shifts?q=zzzzqq&limit=25"),
  row("admin", "shifts: sort=agencyName", "/api/shifts?sort=agencyName&limit=25"),
  row("admin", "shifts: sort=-role, deep offset 30,000", "/api/shifts?sort=-role&limit=25&offset=30000"),
  row("admin", "shifts: sort=status", "/api/shifts?sort=status&limit=25"),
  row("admin", "shifts: week window", `/api/shifts?${WEEK}&sort=-date&limit=25`),
  row("admin", "shifts: month window, status=open", `/api/shifts?${MONTH}&status=open&sort=-date&limit=25`),
  row("admin", "shifts: today only", "/api/shifts?from=2026-11-27&to=2026-11-27&limit=25"),
  row("admin", "shifts: empty window (year 2031)", "/api/shifts?from=2031-01-01&to=2031-12-31&limit=25"),
  row("admin", "shifts: claimedBy=nurse-1 (heavy)", "/api/shifts?claimedBy=nurse-1&sort=-date&limit=10"),
  row("admin", "shifts: limit=100, offset 25,000", "/api/shifts?limit=100&offset=25000"),
  row("admin", "shift counts", "/api/shifts/counts"),
  row("admin", "shift counts: week window", `/api/shifts/counts?${WEEK}`),
  row("admin", "one shift /api/shifts/shift-25000", "/api/shifts/shift-25000"),
  row("admin", "SPEC: GET /api/shifts with no limit (every shift)", "/api/shifts", "spec"),
  row("admin", "credentials: pending, newest first (the admin page)", "/api/credentials?status=pending&limit=10"),
  row("admin", "credentials: approved, deep offset 7,000", "/api/credentials?status=approved&limit=10&offset=7000"),
  row("admin", "credentials: all, deep offset 12,000", "/api/credentials?limit=10&offset=12000"),
  row("admin", "credentials: q=Maria", "/api/credentials?q=Maria&limit=10"),
  row("admin", "credentials: q=license-vol-nurse-12", "/api/credentials?q=license-vol-nurse-12&limit=10"),
  row("admin", "credentials: sort=nurseName", "/api/credentials?sort=nurseName&limit=10"),
  row("admin", "credentials: sort=expiresOn, pending", "/api/credentials?status=pending&sort=expiresOn&limit=10"),
  row("admin", "credentials: one nurse's credentials (nurseId filter)", `/api/credentials?${new URLSearchParams({ nurseId: "vol-nurse-77" })}`),
  row("admin", "cancellations: first page", "/api/cancellations?limit=10"),
  row("admin", "cancellations: deep offset 4,990", "/api/cancellations?limit=10&offset=4990"),
  row("admin", "cancellations: reason=no-show", "/api/cancellations?reason=no-show&limit=10"),
  row("admin", "cancellations: q=Lopez", "/api/cancellations?q=Lopez&limit=10"),
  row("admin", "cancellations: sort=shiftId", "/api/cancellations?sort=shiftId&limit=10"),
  row("admin", "cancellations: 25 shift ids (the cancelled marker)", `/api/cancellations?shiftId=${Array.from({ length: 25 }, (_, i) => `shift-${i + 4}`).join(",")}`),
  row("admin", "audit: first page", "/api/audit-log?limit=10"),
  row("admin", "audit: deep offset 99,990", "/api/audit-log?limit=10&offset=99990"),
  row("admin", "audit: outcome=denied", "/api/audit-log?outcome=denied&limit=10"),
  row("admin", "audit: q=claim (matches many)", "/api/audit-log?q=claim&limit=10"),
  row("admin", "audit: q=claim, deep offset 20,000", "/api/audit-log?q=claim&limit=10&offset=20000"),
  row("admin", "audit: q=Maria (actor name)", "/api/audit-log?q=Maria&limit=10"),
  row("admin", "audit: q=shift-12345 (target)", "/api/audit-log?q=shift-12345&limit=10"),
  row("admin", "audit: sort=actorName", "/api/audit-log?sort=actorName&limit=10"),
  row("admin", "audit: sort=action, outcome=denied", "/api/audit-log?sort=action&outcome=denied&limit=10"),
  row("admin", "audit: actorId=admin-1", "/api/audit-log?actorId=nurse-1&limit=10"),
  row("admin", "audit: limit=1 (a count per outcome)", "/api/audit-log?outcome=ok&limit=1"),
  row("admin", "timesheets: first page (the admin page)", "/api/timesheets?sort=-date&limit=10"),
  row("admin", "timesheets: deep offset 24,000", "/api/timesheets?sort=-date&limit=10&offset=24000"),
  row("admin", "timesheets: default order, deep offset", "/api/timesheets?limit=10&offset=20000"),
  row("admin", "timesheets: q=Maria", "/api/timesheets?q=Maria&limit=10"),
  row("admin", "timesheets: q=RN", "/api/timesheets?q=RN&limit=10"),
  row("admin", "timesheets: sort=hours", "/api/timesheets?sort=hours&limit=10"),
  row("admin", "timesheets: sort=nurseName", "/api/timesheets?sort=nurseName&limit=10"),
  row("admin", "timesheets: sort=-agencyName, deep offset", "/api/timesheets?sort=-agencyName&limit=10&offset=15000"),
  row("admin", "timesheets: week window", `/api/timesheets?${WEEK}&limit=10`),
  row("admin", "timesheets: month window, sort=hours", `/api/timesheets?${MONTH}&sort=hours&limit=10`),
  row("admin", "timesheets: agencyId=agency-a", "/api/timesheets?agencyId=agency-a&limit=10"),
  row("admin", "timesheets: nurseId=nurse-1", "/api/timesheets?nurseId=nurse-1&limit=10"),
  row("admin", "directory: q=Maria", "/api/directory?q=Maria&limit=6"),
  row("admin", "directory: q=Volume (matches every volume agency)", "/api/directory?q=Volume&limit=6"),
  row("admin", "directory: q=a, role=nurse, deep offset 9,000", "/api/directory?q=a&role=nurse&limit=50&offset=9000"),
  row("admin", "directory: 100 ids", `/api/directory?ids=${Array.from({ length: 100 }, (_, i) => `vol-nurse-${i * 97 + 1}`).join(",")}`),
  row("admin", "directory: q matches nothing", "/api/directory?q=zzzzqq&limit=6"),
  row("admin", "audit export: every row (CSV)", "/api/audit-log/export", "csv"),
  row("admin", "audit export: outcome=denied (CSV)", "/api/audit-log/export?outcome=denied", "csv"),
  row("admin", "audit export: q=Maria (CSV)", "/api/audit-log/export?q=Maria", "csv"),
  row("admin", "timesheets export: every row (CSV)", "/api/timesheets/export", "csv"),
  row("admin", "timesheets export: month window, q=RN (CSV)", `/api/timesheets/export?${MONTH}&q=RN`, "csv"),

  // Agency page, the big agency (agency-a owns 10% of the shifts) and a small one
  row("agencyA", "agency-a shifts: first page (the agency page)", "/api/agencies/agency-a/shifts?sort=-id&limit=25"),
  row("agencyA", "agency-a shifts: deep offset 4,900", "/api/agencies/agency-a/shifts?sort=-id&limit=25&offset=4900"),
  row("agencyA", "agency-a shifts: status=filled", "/api/agencies/agency-a/shifts?status=filled&sort=-id&limit=25"),
  row("agencyA", "agency-a shifts: q=lpn", "/api/agencies/agency-a/shifts?q=lpn&sort=-id&limit=25"),
  row("agencyA", "agency-a shifts: q=shift-4", "/api/agencies/agency-a/shifts?q=shift-4&sort=-id&limit=25"),
  row("agencyA", "agency-a shifts: sort=date", "/api/agencies/agency-a/shifts?sort=date&limit=25"),
  row("agencyA", "agency-a shifts: week window", `/api/agencies/agency-a/shifts?${WEEK}&sort=-id&limit=25`),
  row("agencyA", "agency-a shift counts", "/api/agencies/agency-a/shifts/counts"),
  row("agencyA", "agency-a shift counts: week window", `/api/agencies/agency-a/shifts/counts?${WEEK}`),
  row("agencyA", "agency-a cancellations", "/api/cancellations?limit=10"),
  row("agencyA", "agency-a cancellations: deep offset", "/api/cancellations?limit=10&offset=480"),
  row("agencyA", "agency-a cancellations: reason=advance, q=Lopez", "/api/cancellations?reason=advance&q=Lopez&limit=10"),
  row("agencyA", "agency-a timesheets: first page", "/api/timesheets?sort=-date&limit=10"),
  row("agencyA", "agency-a timesheets: deep offset 2,000", "/api/timesheets?sort=-date&limit=10&offset=2000"),
  row("agencyA", "agency-a timesheets: q=Maria, week window", `/api/timesheets?q=Maria&${WEEK}&limit=10`),
  row("agencyA", "agency-a timesheets: sort=hours", "/api/timesheets?sort=hours&limit=10"),
  row("agencyA", "agency-a directory ids (names on the page)", `/api/directory?ids=${Array.from({ length: 25 }, (_, i) => `vol-nurse-${i * 31 + 1}`).join(",")}`),
  row("agencyA", "agency-a directory: q=Volume", "/api/directory?q=Volume&limit=6"),
  row("agencyA", "agency-a timesheets export (CSV)", "/api/timesheets/export", "csv"),
  row("agency3", "agency-3 shifts: first page", "/api/agencies/vol-agency-3/shifts?sort=-id&limit=25"),
  row("agency3", "agency-3 shift counts", "/api/agencies/vol-agency-3/shifts/counts"),
  row("agency3", "agency-3 cancellations", "/api/cancellations?limit=10"),
  row("agency3", "agency-3 timesheets", "/api/timesheets?sort=-date&limit=10"),
  row("agency3", "SPEC: agency-3 list with no limit", "/api/agencies/vol-agency-3/shifts", "spec"),
  row("agencyA", "SPEC: agency-a list with no limit", "/api/agencies/agency-a/shifts", "spec"),

  // Nurse page, the heavy nurse (nurse-1) and an ordinary one
  row("nurse1", "nurse open shifts (the nurse page)", "/api/shifts?status=open&sort=date&limit=25"),
  row("nurse1", "nurse open shifts: deep offset 20,000", "/api/shifts?status=open&sort=date&limit=25&offset=20000"),
  row("nurse1", "nurse open shifts: q=RN", "/api/shifts?status=open&q=RN&sort=date&limit=25"),
  row("nurse1", "nurse open shifts: sort=-role", "/api/shifts?status=open&sort=-role&limit=25"),
  row("nurse1", "nurse open shifts: sort=agencyName", "/api/shifts?status=open&sort=agencyName&limit=25"),
  row("nurse1", "nurse open shifts: today", "/api/shifts?status=open&from=2026-11-27&to=2026-11-27&sort=date&limit=25"),
  row("nurse1", "nurse open shifts: week window", `/api/shifts?status=open&${WEEK}&sort=date&limit=25`),
  row("nurse1", "nurse my shifts (nurse-1 holds 360+)", "/api/shifts?claimedBy=nurse-1&sort=-date&limit=10"),
  row("nurse1", "nurse my shifts: deep offset 350", "/api/shifts?claimedBy=nurse-1&sort=-date&limit=10&offset=350"),
  row("nurse1", "nurse my shifts: week window", `/api/shifts?claimedBy=nurse-1&${WEEK}&sort=-date&limit=10`),
  row("nurse1", "nurse credentials", "/api/credentials?limit=10"),
  row("nurse1", "nurse timesheets", "/api/timesheets?sort=-date&limit=10"),
  row("nurse1", "nurse timesheets: deep offset 150", "/api/timesheets?sort=-date&limit=10&offset=150"),
  row("nurse1", "nurse timesheets: q=RN, sort=hours", "/api/timesheets?q=RN&sort=hours&limit=10"),
  row("nurse1", "nurse timesheets export (CSV)", "/api/timesheets/export", "csv"),
  row("nurse1", "nurse cancellations", "/api/cancellations?limit=10"),
  row("nurse1", "nurse directory q=Volume (agencies only)", "/api/directory?q=Volume&limit=6"),
  row("nurse1", "nurse shift counts", "/api/shifts/counts"),
  row("nurse5", "ordinary nurse: my shifts", "/api/shifts?claimedBy=vol-nurse-5&sort=-date&limit=10"),
  row("nurse5", "ordinary nurse: open shifts", "/api/shifts?status=open&sort=date&limit=25"),
  row("nurse5", "ordinary nurse: timesheets", "/api/timesheets?sort=-date&limit=10"),
  row("nurse5", "ordinary nurse: credentials", "/api/credentials?limit=10"),
];

type Measured = Probe & { status: number; ms: number[]; total: string | null; rows: number | null; bytes: number };

async function runProbe(probe: Probe, tokens: Record<Who, string>): Promise<Measured> {
  const ms: number[] = [];
  let last = { status: 0, total: null as string | null, rows: null as number | null, bytes: 0 };
  for (let attempt = 0; attempt < 3; attempt++) {
    const start = performance.now();
    const response = await fetch(`${BASE}${probe.path}`, { headers: { authorization: `Bearer ${tokens[probe.who]}` } });
    const body = Buffer.from(await response.arrayBuffer());
    ms.push(performance.now() - start);
    let rows: number | null = null;
    if (response.headers.get("content-type")?.startsWith("text/csv")) rows = body.toString("utf8").split("\r\n").length - 2;
    else if (response.status === 200 && response.headers.get("content-type")?.includes("json")) {
      const data = JSON.parse(body.toString("utf8")) as Record<string, unknown>;
      const list = Object.values(data).find(Array.isArray);
      rows = list ? list.length : null;
    }
    last = { status: response.status, total: response.headers.get("x-total-count"), rows, bytes: body.length };
  }
  return { ...probe, ...last, ms };
}

// ---------------------------------------------------------------------------------------------
// 2. Screens

type ScreenResult = { name: string; who: Who; ms: number; lists: { count: string; rows: number }[]; calls: number; slowestCall: number; biggestCall: number; note: string };

type Call = { url: string; ms: number; bytes: number; total: string | null; status: number };

async function screen(page: Page, who: Who, name: string, path: string, expectedLists: number): Promise<ScreenResult> {
  const calls: Call[] = [];
  const starts = new Map<string, number>();
  const onRequest = (request: { url(): string }) => void (request.url().includes("/api/") && starts.set(request.url(), performance.now()));
  const reading: Promise<void>[] = [];
  const onResponse = (response: Response) => {
    const url = response.url();
    if (!url.includes("/api/")) return;
    const started = starts.get(url) ?? performance.now();
    const ms = performance.now() - started;
    reading.push(
      (async () => {
        const body = await response.body().catch(() => Buffer.alloc(0));
        calls.push({ url: url.replace(BASE, ""), ms, bytes: body.length, total: await response.headerValue("x-total-count").catch(() => null), status: response.status() });
      })(),
    );
  };
  page.on("request", onRequest);
  page.on("response", onResponse);

  const start = performance.now();
  await page.goto(`${BASE}${path}`);
  // Every list says "Showing X of N" once it has loaded: wait for all of them, and for nothing to be busy.
  await page.waitForFunction(
    (expected) => [...document.querySelectorAll(".count")].filter((count) => /^Showing/.test(count.textContent ?? "")).length >= expected && !document.querySelector('.list-body[aria-busy="true"]'),
    expectedLists,
    { timeout: 60_000 },
  );
  const ms = performance.now() - start;
  page.off("request", onRequest);
  page.off("response", onResponse);
  await Promise.all(reading);

  const lists = await page.evaluate(() =>
    [...document.querySelectorAll(".count")].filter((count) => /^Showing/.test(count.textContent ?? "")).map((count) => {
      const section = count.closest("section, [role=region]") ?? document.body;
      const rows = section.querySelectorAll("li, tbody tr, [data-row]").length;
      return { count: count.textContent ?? "", rows };
    }),
  );

  const notes: string[] = [];
  for (const call of calls) {
    if (call.status !== 200) notes.push(`${call.url} answered ${call.status}`);
    const limit = new URL(call.url, BASE).searchParams.get("limit");
    if (!limit && /\/api\/(shifts|agencies\/[^/]+\/shifts)(\?|$)/.test(call.url) && !/counts/.test(call.url)) notes.push(`UNBOUNDED ${call.url}`);
    if (limit && Number(limit) > 100) notes.push(`limit ${limit} on ${call.url}`);
  }
  // "Showing 26–50 of 6,002": the N must be the X-Total-Count of a request the page made.
  const totals = new Set(calls.map((call) => call.total).filter(Boolean));
  for (const list of lists) {
    const shownTotal = /of\s+([\d,]+)/.exec(list.count)?.[1]?.replace(/,/g, "");
    if (!shownTotal) notes.push(`no total in "${list.count}"`);
    else if (!totals.has(shownTotal) && !calls.some((call) => /counts/.test(call.url))) notes.push(`"${list.count}": no request had X-Total-Count ${shownTotal}`);
    else if (!totals.has(shownTotal)) notes.push(`"${list.count}": total ${shownTotal} came from a counts route`);
    if (list.rows > 100) notes.push(`${list.rows} rows on screen under "${list.count}"`);
  }
  if (lists.length < expectedLists) notes.push(`${lists.length} of ${expectedLists} lists showed a count`);
  const slowest = calls.reduce((a, b) => (b.ms > a ? b.ms : a), 0);
  const biggest = calls.reduce((a, b) => (b.bytes > a ? b.bytes : a), 0);
  for (const note of notes) fail(`${name} (${who}): ${note}`);
  return { name, who, ms, lists, calls: calls.length, slowestCall: slowest, biggestCall: biggest, note: notes.join("; ") };
}

async function newSession(browser: import("@playwright/test").Browser, who: Who) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${BASE}/`);
  await page.getByTestId("login-email-input").fill(PEOPLE[who]);
  await page.getByTestId("login-password-input").fill(PASSWORD);
  await page.getByTestId("login-submit-button").click();
  await page.waitForURL((url) => url.pathname !== "/");
  return { context, page };
}

// ---------------------------------------------------------------------------------------------

console.log(`Volume check of ${BASE}\n`);
const tokens = Object.fromEntries(await Promise.all((Object.keys(PEOPLE) as Who[]).map(async (who) => [who, await login(who)]))) as Record<Who, string>;

const measured: Measured[] = [];
for (const probe of probes) measured.push(await runProbe(probe, tokens));

console.log("## Routes\n");
console.log("| Role | Request | Status | Median ms | Slowest ms | Rows | X-Total-Count | KB |");
console.log("|---|---|---|---|---|---|---|---|");
for (const m of measured) {
  const cold = m.ms[0];
  void cold;
  console.log(`| ${m.who} | ${m.name} | ${m.status} | ${fixed(median(m.ms))} | ${fixed(Math.max(...m.ms))} | ${m.rows ?? ""} | ${m.total ?? ""} | ${(m.bytes / 1024).toFixed(1)} |`);
  if (m.status !== 200) fail(`${m.name}: answered ${m.status}`);
  if (!m.unbounded && m.rows !== null && m.rows > 100) fail(`${m.name}: ${m.rows} rows, more than 100`);
  if (!m.unbounded && m.status === 200 && m.total === null && !/counts|\/api\/me|shifts\/shift-/.test(m.path)) fail(`${m.name}: no X-Total-Count`);
}

// A shift that has a cancellation, for its record page.
const cancelledShift = (await (await fetch(`${BASE}/api/cancellations?limit=1`, { headers: { authorization: `Bearer ${tokens.admin}` } })).json() as { cancellations: { shiftId: string }[] }).cancellations[0].shiftId;

const browser = await chromium.launch();
const results: ScreenResult[] = [];
const run = async (who: Who, items: [string, string, number][]) => {
  const { context, page } = await newSession(browser, who);
  for (const [name, path, lists] of items) results.push(await screen(page, who, name, path, lists));
  await context.close();
};

// Cold and warm: each page twice, because the first request to a route also compiles nothing (production build) but warms the database cache.
await run("nurse1", [
  ["/nurse (heavy nurse-1)", "/nurse", 4],
  ["/nurse (heavy nurse-1) again", "/nurse", 4],
  ["/nurse: open shifts page 800 of 898", "/nurse?open.page=800", 4],
  ["/nurse: searched, sorted, this week", "/nurse?open.q=rn&open.sort=-date&open.dates=week", 4],
  ["/shifts/shift-25001 (nurse)", "/shifts/shift-25001", 1],
]);
await run("nurse5", [["/nurse (ordinary nurse)", "/nurse", 4]]);
await run("agencyA", [
  ["/agency (agency-a, 5,000 shifts)", "/agency", 3],
  ["/agency again", "/agency", 3],
  ["/agency: shifts page 150", "/agency?shifts.page=150", 3],
  ["/agency: filled, searched", "/agency?shifts.status=filled&shifts.q=lpn", 3],
  ["/agency: timesheets this month, sorted by hours", "/agency?times.dates=month&times.sort=hours", 3],
  ["/shifts/shift-25000 (agency)", "/shifts/shift-25000", 1],
]);
await run("agency3", [["/agency (a small agency)", "/agency", 3]]);
await run("admin", [
  ["/admin (all 50,003 shifts)", "/admin", 5],
  ["/admin again", "/admin", 5],
  ["/admin: every list on a deep page", "/admin?shifts.page=1999&credentials.page=398&cancellations.page=499&audit.page=9999&times.page=2400", 5],
  ["/admin: every filter on", "/admin?shifts.status=open&shifts.q=rn&credentials.status=approved&cancellations.reason=no-show&audit.outcome=denied&audit.q=claim&times.q=maria", 5],
  ["/admin: 100 rows a page", "/admin?shifts.rows=100&credentials.rows=100&cancellations.rows=100&audit.rows=100&times.rows=100", 5],
  ["/shifts/shift-25000 (admin)", "/shifts/shift-25000", 1],
  [`/shifts/${cancelledShift} (admin, a cancelled shift)`, `/shifts/${cancelledShift}`, 1],
  ["/nurses/nurse-1 (heavy nurse record)", "/nurses/nurse-1", 3],
  ["/nurses/vol-nurse-77", "/nurses/vol-nurse-77", 3],
  ["/agencies/agency-a (agency record)", "/agencies/agency-a", 2],
  ["/agencies/vol-agency-3", "/agencies/vol-agency-3", 2],
]);

// The quick jump: Ctrl+K, type, and time until the first result appears.
const jumps: { who: Who; text: string; ms: number; results: number }[] = [];
for (const [who, path] of [["admin", "/admin"], ["agencyA", "/agency"], ["nurse1", "/nurse"]] as [Who, string][]) {
  const { context, page } = await newSession(browser, who);
  await page.goto(`${BASE}${path}`);
  await page.waitForFunction(() => document.querySelectorAll(".count").length > 0 && !document.querySelector('.list-body[aria-busy="true"]'));
  for (const text of ["maria", "shift-2500", "volume agency", "zzzzqq"]) {
    const box = page.getByRole("combobox", { name: "Search or jump to" });
    await page.keyboard.press("Control+k");
    // Headless Chromium sometimes drops the first shortcut right after a page settles: the button beside it does the same.
    if (!(await box.isVisible({ timeout: 2_000 }).catch(() => false))) await page.locator("button.jump").click();
    await box.fill("");
    const start = performance.now();
    await box.fill(text);
    await page.waitForResponse((response) => response.url().includes("/api/") && response.request().method() === "GET", { timeout: 15_000 }).catch(() => undefined);
    await page.waitForTimeout(150);
    const count = await page.locator('[role="dialog"] [role="option"], [role="listbox"] [role="option"]').count();
    jumps.push({ who, text, ms: performance.now() - start, results: count });
    if (count > 30) fail(`quick jump "${text}" as ${who} showed ${count} results`);
    await page.keyboard.press("Escape");
  }
  await context.close();
}
await browser.close();

console.log("\n## Screens (production build, headless Chromium)\n");
console.log("| Screen | Role | Ready ms | API calls | Slowest call ms | Biggest answer KB | What each list says | Rows on screen | Problems |");
console.log("|---|---|---|---|---|---|---|---|---|");
for (const r of results) {
  console.log(`| ${r.name} | ${r.who} | ${fixed(r.ms)} | ${r.calls} | ${fixed(r.slowestCall)} | ${(r.biggestCall / 1024).toFixed(1)} | ${r.lists.map((l) => l.count.replace(/\s+/g, " ")).join(" / ")} | ${r.lists.map((l) => l.rows).join(", ")} | ${r.note || "none"} |`);
}
console.log("\n## Quick jump\n");
console.log("| Role | Typed | Ms until results | Results shown |");
console.log("|---|---|---|---|");
for (const j of jumps) console.log(`| ${j.who} | ${j.text} | ${fixed(j.ms)} | ${j.results} |`);

console.log(failures.length ? `\nFAILED (${failures.length}):\n${failures.map((f) => `- ${f}`).join("\n")}` : "\nAll checks passed.");
process.exit(failures.length ? 1 : 0);
