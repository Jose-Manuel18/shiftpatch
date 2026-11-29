import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { auditRefused, rememberSignedIn, requestAction } from "./audit";
import { HttpError } from "./http";

const Session = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(["nurse", "agency", "admin"]),
});

export type SessionUser = z.infer<typeof Session>;
export type Role = SessionUser["role"];

function secret(): Uint8Array {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET must be set to at least 32 characters");
  return new TextEncoder().encode(value);
}

export const signToken = (user: SessionUser): Promise<string> =>
  new SignJWT({ name: user.name, role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(TOKEN_LIFETIME)
    .sign(secret());

/** The opt-in session cookie (B7). `__Host-` makes browsers insist on Secure, Path=/ and no Domain. */
export const SESSION_COOKIE = "__Host-shiftpatch_session";
/** Login sets the cookie only when the request carries this header, so a script that logs in the spec's way gets no cookie. */
export const COOKIE_MODE_HEADER = "x-auth-mode";

const TOKEN_LIFETIME = "12h";
const COOKIE_MAX_AGE = 12 * 60 * 60; // the same 12 hours as the token (rule 42)
const cookieFlags = "Path=/; HttpOnly; Secure; SameSite=Strict";

/** `Set-Cookie` value that signs a browser in for as long as the token lasts. */
export const sessionCookie = (token: string) => `${SESSION_COOKIE}=${token}; Max-Age=${COOKIE_MAX_AGE}; ${cookieFlags}`;
/** `Set-Cookie` value that removes the cookie (same name, path and flags, `Max-Age=0`). */
export const expiredSessionCookie = () => `${SESSION_COOKIE}=; Max-Age=0; ${cookieFlags}`;

export const wantsCookie = (request: Request) => request.headers.get(COOKIE_MODE_HEADER)?.trim().toLowerCase() === "cookie";

/** The token in the session cookie, if the request has one. */
function cookieToken(request: Request): string | undefined {
  for (const part of request.headers.get("cookie")?.split(";") ?? []) {
    const [name, ...value] = part.trim().split("=");
    if (name === SESSION_COOKIE) return value.join("=") || undefined;
  }
  return undefined;
}

/** Origins the request may legitimately come from: its own address, and the host a proxy forwarded it for. */
function ownOrigins(request: Request): string[] {
  const url = new URL(request.url);
  const origins = [url.origin];
  const forwarded = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (forwarded) {
    const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim() || url.protocol.slice(0, -1);
    origins.push(`${protocol}://${forwarded.split(",")[0].trim()}`);
  }
  return origins;
}

const CHANGES_DATA = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Cross-site protection for the cookie (B7). A browser sends the cookie on its own, so a request that changes data
 * and was signed in by the cookie must name its own site in `Origin`. A missing or foreign `Origin` is a 403.
 */
const isCrossSite = (request: Request) =>
  CHANGES_DATA.has(request.method) && !ownOrigins(request).includes(request.headers.get("origin") ?? "");

/**
 * Checks 1 and 2 of AGENTS.md rule 25: signed in (401), then role allowed (403).
 * With no roles listed, any signed-in user passes.
 *
 * The token comes from the `Authorization` header. Only when there is no such header does the session cookie
 * count: a bad header with a good cookie is a 401, never a fallback. A request signed in by the cookie that
 * changes data from another origin is a 403, checked right after "signed in" (B7).
 */
export async function requireUser(request: Request, ...allowed: Role[]): Promise<SessionUser> {
  const key = secret();
  const authorization = request.headers.get("authorization");
  const byCookie = authorization === null;
  const token = byCookie ? cookieToken(request) : authorization.match(/^Bearer (\S+)$/i)?.[1];
  const user = token
    ? await jwtVerify(token, key, { algorithms: ["HS256"] })
        .then(({ payload }) => Session.parse({ id: payload.sub, name: payload.name, role: payload.role }))
        .catch(() => undefined)
    : undefined;
  if (!user) throw new HttpError(401, "Not signed in");
  rememberSignedIn(request, user.id);
  if (byCookie && isCrossSite(request)) await deny(user, request, "Forbidden", 403, "Cross-origin request signed in by cookie");
  if (allowed.length > 0 && !allowed.includes(user.role)) await deny(user, request);
  return user;
}

/** Records the refused attempt in the audit log (rule 33, up to the per-person cap in `auditRefused`), then answers with the error. */
export async function deny(
  user: SessionUser,
  request: Request,
  message = "Forbidden",
  status = 403,
  reason = message,
): Promise<never> {
  await auditRefused({ actorId: user.id, action: requestAction(request), detail: { reason } });
  throw new HttpError(status, message);
}
