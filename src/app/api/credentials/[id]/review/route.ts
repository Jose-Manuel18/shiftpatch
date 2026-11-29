import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { credentials } from "@/db/schema";
import { reportAfterResponse } from "@/lib/analytics/server";
import { audit } from "@/lib/audit";
import { deny, requireUser } from "@/lib/auth";
import { notifyCredentialReviewed } from "@/lib/email/notify";
import { sendAfterResponse, type PendingSend } from "@/lib/email/send";
import { selectCredentials } from "@/lib/credentials";
import { HttpError, json, methodNotAllowed, readBody, route } from "@/lib/http";

const Body = z.object({ decision: z.enum(["approved", "rejected"]) });

export const POST = route(async (request, context: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(request, "admin");
  const { id } = await context.params;
  const { decision } = await readBody(request, Body);

  const [existing] = await db.select({ id: credentials.id }).from(credentials).where(eq(credentials.id, id));
  if (!existing) throw new HttpError(404, "Credential not found");

  // One conditional update, so two admins reviewing at once cannot both succeed.
  const toSend: PendingSend[] = [];
  const reviewed = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(credentials)
      .set({ status: decision, reviewedBy: user.id, reviewedAt: new Date() })
      .where(and(eq(credentials.id, id), eq(credentials.status, "pending")))
      .returning({ id: credentials.id });
    if (row) {
      await audit({ actorId: user.id, action: "credential.review", outcome: "ok", target: id, detail: { decision } }, tx);
      toSend.push(...(await notifyCredentialReviewed(tx, id, decision, user))); // logged (B8); never fails the review
    }
    return row !== undefined;
  });
  if (!reviewed) return deny(user, request, "Credential was already reviewed", 409);
  sendAfterResponse(toSend); // after the answer is out, and only now that the review has committed
  reportAfterResponse(request, user, { name: "credential_reviewed", result: decision });

  const [credential] = await selectCredentials().where(eq(credentials.id, id));
  return json(credential);
});

export { methodNotAllowed as DELETE, methodNotAllowed as GET, methodNotAllowed as PATCH, methodNotAllowed as PUT };
