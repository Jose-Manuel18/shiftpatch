import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { audit, rememberSignedIn, requestAction } from "./audit";
import { HttpError } from "./http";

const Session = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(["nurse", "agency", "admin"]),
});

export type SessionUser = z.infer<typeof Session>;
export type Role = SessionUser["role"];

const TOKEN_LIFETIME = "12h";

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

/**
 * Checks 1 and 2 of AGENTS.md rule 25: signed in (401), then role allowed (403).
 * With no roles listed, any signed-in user passes.
 */
export async function requireUser(request: Request, ...allowed: Role[]): Promise<SessionUser> {
  const key = secret();
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  const user = token
    ? await jwtVerify(token, key, { algorithms: ["HS256"] })
        .then(({ payload }) => Session.parse({ id: payload.sub, name: payload.name, role: payload.role }))
        .catch(() => undefined)
    : undefined;
  if (!user) throw new HttpError(401, "Not signed in");
  rememberSignedIn(request, user.id);
  if (allowed.length > 0 && !allowed.includes(user.role)) await deny(user, request);
  return user;
}

/** Records the refused attempt in the audit log (rule 33), then answers with the error. */
export async function deny(user: SessionUser, request: Request, message = "Forbidden", status = 403): Promise<never> {
  await audit({
    actorId: user.id,
    action: requestAction(request),
    outcome: "denied",
    detail: { reason: message },
  });
  throw new HttpError(status, message);
}
