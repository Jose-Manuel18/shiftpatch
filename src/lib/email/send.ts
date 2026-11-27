import { eq } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db/client";
import { emailLog } from "@/db/schema";
import { pgErrorCode } from "../http";
import { emailConfig, sendPlanned, type Plan } from "./delivery";

/** A log row waiting to be sent: its id and what to send. Made by `notify.ts` inside the action's transaction. */
export type PendingSend = { id: number; plan: Extract<Plan, { status: "sending" }> };

/** Sends each message one after the other and writes the result on its log row. Never throws, never retries. */
export async function sendPending(pending: PendingSend[]): Promise<void> {
  const { transport } = emailConfig();
  for (const { id, plan } of pending) {
    try {
      const outcome = await sendPlanned(plan, transport);
      await db.update(emailLog).set(outcome).where(eq(emailLog.id, id));
    } catch (error) {
      // A row whose update failed stays `held` with reason `sending`. Only the kind of error is logged: its text holds the message.
      console.error("Email result not recorded:", pgErrorCode(error) ?? (error instanceof Error ? error.name : "unknown"));
    }
  }
}

/**
 * Sends after the answer has gone out (`after()`), so a slow or failing provider can never slow the action down, fail it
 * or change its answer. Call it only once the action's transaction has committed. With nothing to send it does nothing.
 */
export function sendAfterResponse(pending: PendingSend[]): void {
  if (pending.length === 0) return;
  try {
    after(() => sendPending(pending));
  } catch {
    // Not inside a request (a script, a test): run it now, still without ever failing the caller.
    void sendPending(pending);
  }
}
