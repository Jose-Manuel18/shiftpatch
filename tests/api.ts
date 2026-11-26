import { SESSION_COOKIE, signToken, type SessionUser } from "@/lib/auth";

/** The seed users from docs/ShiftPatch-Technical-Spec.md, as the token would describe them. */
const USERS = {
  "nurse-1": { id: "nurse-1", name: "Maria Lopez", role: "nurse" },
  "nurse-2": { id: "nurse-2", name: "James Cook", role: "nurse" },
  "agency-a": { id: "agency-a", name: "Sunrise Health Staffing", role: "agency" },
  "agency-b": { id: "agency-b", name: "Metro Care Partners", role: "agency" },
  "admin-1": { id: "admin-1", name: "Alex Kim", role: "admin" },
} satisfies Record<string, SessionUser>;

export type SeedUser = keyof typeof USERS;

type Handler<Params> = (request: Request, context: { params: Promise<Params> }) => Promise<Response>;

type Options<Params> = {
  /** Seed user to sign the Bearer token for. Leave out to call with no token. */
  as?: SeedUser;
  /** Seed user to sign the session cookie for, or `{ raw }` for a cookie value written by hand. Sent in the `Cookie` header. */
  cookie?: SeedUser | { raw: string };
  /** Extra request headers, such as `Origin` or `X-Auth-Mode`. */
  headers?: Record<string, string>;
  /** Sent as JSON. */
  body?: unknown;
  /** Sent as multipart form data (file uploads). */
  form?: FormData;
  /** Dynamic route params, for example `{ id: "shift-1" }`. */
  params?: Params;
  /** Extra request headers, for example `{ "x-real-ip": "203.0.113.7" }` to say where the call came from. */
  headers?: Record<string, string>;
};

/** Calls a route handler directly, the way Next.js would, and returns the raw Response. */
export async function call<Params = Record<string, never>>(
  handler: Handler<Params>,
  method: string,
  path: string,
  options: Options<Params> = {},
): Promise<Response> {
  const headers = new Headers(options.headers);
  if (options.as) headers.set("authorization", `Bearer ${await signToken(USERS[options.as])}`);
  if (options.cookie) {
    const value = typeof options.cookie === "string" ? await signToken(USERS[options.cookie]) : options.cookie.raw;
    headers.set("cookie", `${SESSION_COOKIE}=${value}`);
  }
  for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value);
  let body: BodyInit | undefined = options.form;
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(options.body);
  }
  const request = new Request(`http://test${path}`, { method, headers, body });
  return handler(request, { params: Promise.resolve(options.params as Params) });
}

/** Same as `call`, with the JSON answer already read. */
export async function callJson<Params = Record<string, never>>(...args: Parameters<typeof call<Params>>) {
  const response = await call<Params>(...args);
  return { status: response.status, headers: response.headers, body: (await response.json()) as unknown };
}
