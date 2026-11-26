import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { signToken } from "@/lib/auth";
import { HttpError, json, methodNotAllowed, readBody, route } from "@/lib/http";
import { hashPassword, verifyPassword } from "@/lib/password";

const Body = z.object({
  email: z.string().max(254).trim().toLowerCase(),
  password: z.string().max(200),
});

// Verified when the email is unknown, so a wrong email takes as long as a wrong password.
const decoyHash = hashPassword("decoy");

export const POST = route(async (request) => {
  const { email, password } = await readBody(request, Body);
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const passwordMatches = await verifyPassword(password, user?.passwordHash ?? (await decoyHash));

  if (!user || !passwordMatches) {
    await audit({ actorId: user?.id, action: "auth.login", outcome: "denied", detail: { email } });
    throw new HttpError(401, "Invalid email or password");
  }

  const session = { id: user.id, name: user.name, role: user.role };
  await audit({ actorId: user.id, action: "auth.login", outcome: "ok" });
  return json({ token: await signToken(session), user: session });
});

export { methodNotAllowed as DELETE, methodNotAllowed as GET, methodNotAllowed as PATCH, methodNotAllowed as PUT };
