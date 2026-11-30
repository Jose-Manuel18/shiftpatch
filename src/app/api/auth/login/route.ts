import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { reportAfterResponse } from "@/lib/analytics/server";
import { audit } from "@/lib/audit";
import { sessionCookie, signToken, wantsCookie } from "@/lib/auth";
import { HttpError, json, methodNotAllowed, readBody, route } from "@/lib/http";
import { clearLoginFailures, firstRefusalOfBlock, loginKeys, loginRetryAfter, recordLoginFailure } from "@/lib/login-limit";
import { hashPassword, verifyPassword } from "@/lib/password";

// Missing or over-long fields count as wrong credentials, so every failed login gets the spec's single 401 (rule 42).
const Body = z.object({
  email: z.string().trim().toLowerCase().default(""),
  password: z.string().default(""),
});

// Verified when the email is unknown, so a wrong email takes as long as a wrong password.
const decoyHash = hashPassword("decoy");

export const POST = route(async (request) => {
  const { email: rawEmail, password: rawPassword } = await readBody(request, Body);
  const tooLong = rawEmail.length > 254 || rawPassword.length > 200;
  const email = tooLong ? "" : rawEmail;
  const password = tooLong ? "" : rawPassword;
  const keys = loginKeys(request, email);
  // Checked before the password, and the same answer for a known and an unknown email, so it reveals nothing.
  const retryAfter = await loginRetryAfter(keys);
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (retryAfter !== undefined) {
    // One audit row per block, not per refusal: a stranger could repeat the refusal without end (B17).
    if (await firstRefusalOfBlock(keys)) {
      await audit({ actorId: user?.id, action: "auth.login", outcome: "denied", detail: { reason: "rate-limited" } });
    }
    return json({ error: "Too many failed logins, try again later" }, 429, { "Retry-After": String(retryAfter) });
  }

  const passwordMatches = await verifyPassword(password, user?.passwordHash ?? (await decoyHash));

  if (!user || !passwordMatches) {
    // Both failures do the same work (one counter write, one audit row), so a wrong email takes as long as a wrong password.
    await recordLoginFailure(keys);
    // The typed email is not stored: people sometimes type a password into that field.
    await audit({ actorId: user?.id, action: "auth.login", outcome: "denied" });
    throw new HttpError(401, "Invalid email or password");
  }

  await clearLoginFailures(keys);
  const session = { id: user.id, name: user.name, role: user.role };
  await audit({ actorId: user.id, action: "auth.login", outcome: "ok" });
  const token = await signToken(session);
  reportAfterResponse(request, session, { name: "signed_in" }); // after the answer, if the person is measured (README, "Analytics")
  // The cookie is opt-in (B7): a script that logs in the spec's way gets exactly the spec's answer and no cookie.
  return json({ token, user: session }, 200, wantsCookie(request) ? { "Set-Cookie": sessionCookie(token) } : undefined);
});

export { methodNotAllowed as DELETE, methodNotAllowed as GET, methodNotAllowed as PATCH, methodNotAllowed as PUT };
