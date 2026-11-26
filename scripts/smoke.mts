// Runs the spec's own examples against a running app. Usage: pnpm smoke <base url> [--production]
// It CHANGES data (claims, cancels, posts, uploads) and expects the untouched seed data,
// so run `pnpm db:seed` before and after. Only local addresses run without --production (scripts/guard.ts).
import assert from "node:assert/strict";
import { smokeTargetError } from "./guard";

const target = smokeTargetError(process.argv.slice(2));
if ("error" in target) {
  console.error(target.error);
  process.exit(1);
}
const { base } = target;

type Answer = { status: number; body: unknown };

async function api(method: string, path: string, token?: string, body?: unknown): Promise<Answer> {
  const isForm = body instanceof FormData;
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body !== undefined && !isForm && { "content-type": "application/json" }),
    },
    body: body === undefined || isForm ? (body as FormData | undefined) : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text.startsWith("{") ? JSON.parse(text) : text.slice(0, 80) };
}

async function login(email: string): Promise<string> {
  const { status, body } = await api("POST", "/api/auth/login", undefined, { email, password: "Trial2026!" });
  assert.equal(status, 200, `login ${email}`);
  return (body as { token: string }).token;
}

let passed = 0;
function check(name: string, actual: unknown, expected: unknown) {
  assert.deepStrictEqual(actual, expected, name);
  passed += 1;
  console.log(`ok  ${name}`);
}

const sunrise = { agencyId: "agency-a", agencyName: "Sunrise Health Staffing" };
const shift1 = { id: "shift-1", ...sunrise, role: "RN", date: "2026-10-02", startTime: "19:00", endTime: "07:00", status: "open", claimedBy: null };
const shift2 = { id: "shift-2", ...sunrise, role: "LPN", date: "2026-10-03", startTime: "07:00", endTime: "19:00", status: "filled", claimedBy: "nurse-1" };
const shift3 = { id: "shift-3", agencyId: "agency-b", agencyName: "Metro Care Partners", role: "RN", date: "2026-10-04", startTime: "19:00", endTime: "07:00", status: "open", claimedBy: null };

const [maria, james, agencyA, agencyB, admin] = await Promise.all(
  ["maria.lopez@example.com", "james.cook@example.com", "admin@sunrisehealth.example", "admin@metrocare.example", "alex.kim@example.com"].map(login),
);

const firstLogin = await api("POST", "/api/auth/login", undefined, { email: "maria.lopez@example.com", password: "Trial2026!" });
const { token, ...loginRest } = firstLogin.body as { token: string };
check("login answer shape", [loginRest, token.split(".").length], [{ user: { id: "nurse-1", name: "Maria Lopez", role: "nurse" } }, 3]);
check("wrong password", await api("POST", "/api/auth/login", undefined, { email: "maria.lopez@example.com", password: "x" }), { status: 401, body: { error: "Invalid email or password" } });
check("no token", await api("GET", "/api/shifts"), { status: 401, body: { error: "Not signed in" } });
check("unknown route", await api("GET", "/api/nope", maria), { status: 404, body: { error: "Not found" } });
check("all shifts (seed)", await api("GET", "/api/shifts", maria), { status: 200, body: { shifts: [shift1, shift2, shift3] } });
check("agency-a own shifts", await api("GET", "/api/agencies/agency-a/shifts", agencyA), { status: 200, body: { agencyId: "agency-a", shifts: [shift1, shift2] } });
check("agency-b own shifts", await api("GET", "/api/agencies/agency-b/shifts", agencyB), { status: 200, body: { agencyId: "agency-b", shifts: [shift3] } });
check("agency A asks for agency B", await api("GET", "/api/agencies/agency-b/shifts", agencyA), { status: 403, body: { error: "Forbidden" } });
check("expired nurse claims", await api("POST", "/api/shifts/shift-3/claim", james), { status: 403, body: { error: "Credential expired, cannot claim shift" } });
check("Maria claims shift-1", await api("POST", "/api/shifts/shift-1/claim", maria), { status: 200, body: { ...shift1, status: "filled", claimedBy: "nurse-1" } });
check("second claim", await api("POST", "/api/shifts/shift-1/claim", maria), { status: 409, body: { error: "Shift is no longer open" } });
check("no-show cancel", await api("POST", "/api/shifts/shift-2/cancel", agencyA, { reason: "no-show" }), {
  status: 200,
  body: { ...shift2, status: "open", claimedBy: null, cancellation: { reason: "no-show", previousNurseId: "nurse-1" } },
});
check("agency posts a shift", await api("POST", "/api/shifts", agencyA, { role: "RN", date: "2026-10-05", startTime: "07:00", endTime: "19:00" }), {
  status: 201,
  body: { id: "shift-4", ...sunrise, role: "RN", date: "2026-10-05", startTime: "07:00", endTime: "19:00", status: "open", claimedBy: null },
});
// Two claims at the same moment on the real database: exactly one wins.
const race = await Promise.all([api("POST", "/api/shifts/shift-4/claim", maria), api("POST", "/api/shifts/shift-4/claim", maria)]);
check("simultaneous claims", race.map((answer) => answer.status).sort(), [200, 409]);
check("value the database cannot store", await api("GET", "/api/shifts?claimedBy=%00", maria), { status: 400, body: { error: "Invalid input" } });
check("wrong method", await api("GET", "/api/auth/login"), { status: 405, body: { error: "Method not allowed" } });
check("nurse cannot post", (await api("POST", "/api/shifts", maria, { role: "RN", date: "2026-10-05", startTime: "07:00", endTime: "19:00" })).status, 403);

// Overlap rule on the real database: Maria now holds shift-1 (2026-10-02 19:00 to 07:00).
const overlapping = await api("POST", "/api/shifts", agencyB, { role: "RN", date: "2026-10-02", startTime: "22:00", endTime: "23:00" });
check("overlapping claim", await api("POST", `/api/shifts/${(overlapping.body as { id: string }).id}/claim`, maria), {
  status: 409,
  body: { error: "Shift overlaps with a shift you already hold" },
});

// Credential flow: upload, admin approves, the nurse can claim.
const pdf = new Blob([new TextEncoder().encode("%PDF-1.4 smoke test")]);
const form = new FormData();
form.set("file", pdf, "license.pdf");
form.set("expiresOn", "2027-06-01");
const uploaded = await api("POST", "/api/credentials", james, form);
check("upload is pending", [uploaded.status, (uploaded.body as { status: string }).status], [201, "pending"]);
check("still blocked while pending", (await api("POST", "/api/shifts/shift-3/claim", james)).status, 403);
const credentialId = (uploaded.body as { id: string }).id;
check("admin approves", (await api("POST", `/api/credentials/${credentialId}/review`, admin, { decision: "approved" })).status, 200);
check("approved nurse claims", (await api("POST", "/api/shifts/shift-3/claim", james)).status, 200);
check("other nurse cannot read the file", (await api("GET", `/api/credentials/${credentialId}/file`, maria)).status, 403);
check("audit log is admin only", [(await api("GET", "/api/audit-log", admin)).status, (await api("GET", "/api/audit-log", maria)).status], [200, 403]);
check("timesheets answer", (await api("GET", "/api/timesheets", admin)).status, 200);

console.log(`\n${passed} checks passed against ${base}`);
