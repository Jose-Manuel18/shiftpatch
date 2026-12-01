import { eq } from "drizzle-orm";
import { after } from "next/server";
import { PostHog } from "posthog-node";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { POSTHOG_INGEST_HOST } from "../ingest";
import { agencyPseudonym, userPseudonym } from "./pseudonym";
import { SERVER_SCHEMA, type ServerEventName, type Validator } from "./schema";
import { consentRequired, isOptedOut, posthogKey, privacySignal } from "./signals";

// The business events, sent from the server (task I7). Each is reported by its route right after the change was saved, and sent
// only once the answer is out (`after()`), so PostHog being slow or down can never slow an action down, fail it or change what it
// answers. Who it is about is a pseudonym (`./pseudonym.ts`), never an id; its properties are fixed words (`./schema.ts`). Nothing
// is sent when the request carries a browser privacy signal (GPC, DNT) or when the person opted out. README, "Analytics".
//
// Imports go one way (routes import this file, never the reverse), and `../auth` is a type import only: a cycle between files in
// `src/lib/` passes the tests but breaks the production build.

type Env = Record<string, string | undefined>;

/** Who did it: the signed-in person. Only `role` is ever sent as a property. */
export type Actor = { id: string; role: "nurse" | "agency" | "admin" };

/** The events, with what each one needs. `agencyId` is the agency that owns the shift: it becomes the `agency` group (never a name). */
export type ServerEvent =
  | { name: "signed_in" }
  | { name: "shift_claimed"; agencyId: string }
  | { name: "claim_refused"; status: number; agencyId?: string }
  | { name: "shift_cancelled"; reason: "no-show" | "advance"; agencyId: string }
  | { name: "shift_posted" }
  | { name: "shift_deleted"; agencyId: string }
  | { name: "credential_uploaded" }
  | { name: "credential_reviewed"; result: "approved" | "rejected" };

export type Message = {
  /** Missing on purpose when nobody can be named: PostHog then makes a random id and keeps no person profile. */
  distinctId?: string;
  event: ServerEventName;
  properties: Record<string, unknown>;
  groups?: { agency: string };
};

/**
 * What goes to PostHog for one event: the pseudonym as the person, `role` and the event's own fixed words as properties (each
 * checked against `SERVER_SCHEMA`, so anything else is left out), and the `agency` group. With no `ANALYTICS_ID_SECRET` the event is
 * anonymous: no id (PostHog makes a random one and keeps no person profile) and no group. Nobody is identified.
 */
export function buildMessage(actor: Actor, event: ServerEvent, env: Env = process.env): Message {
  const raw: Record<string, unknown> = { ...event, role: actor.role };
  const properties: Record<string, unknown> = {};
  for (const [key, check] of Object.entries<Validator>(SERVER_SCHEMA[event.name])) {
    if (check(raw[key])) properties[key] = raw[key];
  }

  const distinctId = userPseudonym(actor.id, env);
  if (!distinctId) return { event: event.name, properties };

  // An agency's own events belong to its group. A shift's events belong to the agency that owns the shift.
  const agencyId = "agencyId" in event && event.agencyId ? event.agencyId : actor.role === "agency" ? actor.id : undefined;
  const agency = agencyId ? agencyPseudonym(agencyId, env) : undefined;
  return { distinctId, event: event.name, properties, ...(agency ? { groups: { agency } } : {}) };
}

async function deliver(key: string, actor: Actor, event: ServerEvent, env: Env): Promise<void> {
  try {
    // The person's own switch, read now (after the answer), so it costs the action nothing. An unknown person is not measured.
    const [row] = await db.select({ choice: users.analyticsOptOut }).from(users).where(eq(users.id, actor.id)).limit(1);
    if (!row || isOptedOut(row.choice, consentRequired(env))) return;

    const message = buildMessage(actor, event, env);
    // One short-lived client per delivery: serverless functions are frozen after the answer, so nothing may wait in a queue.
    const client = new PostHog(key, {
      host: POSTHOG_INGEST_HOST,
      flushAt: 1,
      flushInterval: 0,
      disableGeoip: true,
      captureCompression: "none",
      requestTimeout: 3000,
      fetchRetryCount: 0,
      captureMaxRetries: 0,
    });
    // PostHog reports a failed send through this event. Without a listener an EventEmitter would throw.
    client.on("error", () => undefined);
    client.capture({ ...message, disableGeoip: true });
    await client.shutdown(3000);
  } catch (error) {
    // Only the kind of error: never the message, which could carry the event.
    console.error("Analytics event not sent:", error instanceof Error ? error.name : "unknown");
  }
}

/**
 * Reports one event after the answer has gone out. Call it only once the change has been saved (or, for `claim_refused`, once it
 * was refused). It never throws and never waits: with no key, a browser privacy signal on the request or no one to measure, it
 * does nothing; the person's own switch is read inside the delayed part.
 */
export function reportAfterResponse(request: Request, actor: Actor, event: ServerEvent, env: Env = process.env): void {
  try {
    const key = posthogKey(env);
    if (!key || privacySignal(request.headers)) return;
    const task = () => deliver(key, actor, event, env);
    try {
      after(task);
    } catch {
      // Not inside a request (a script, a test): run it now, still without ever failing the caller.
      void task();
    }
  } catch {
    // Analytics must never break an action.
  }
}
