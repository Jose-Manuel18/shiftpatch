import { and, count, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { credentials, emailLog, users } from "@/db/schema";
import { pgErrorCode } from "../http";
import type { Shift } from "../shifts";
import { cancelledDrafts, claimedDrafts, reviewedDraft, type CancelReason, type Draft, type Person } from "./messages";
import { DAILY_SEND_CAP, DAILY_SEND_CAP_PER_PERSON, emailConfig, planDelivery, SENDING } from "./delivery";
import type { PendingSend } from "./send";

// The three places a notification starts (B8): a claim, a cancel and a credential review. Each is called by its route right
// after the change succeeded, with the change's own transaction, so a log row exists only for a change that happened. A
// notification must never fail the action or change its answer: the work runs in a savepoint, so if anything in it fails
// (a missing recipient, a refused insert) only the log rows are rolled back and the change goes on to commit. Nothing is sent
// here: a message to be sent is written `held` with reason `sending` and handed back, and the route sends it after its
// answer (`sendAfterResponse`), once the transaction has committed.
//
// Imports stay one way (routes import this file, never the reverse), and `../shifts` is a type import only: a cycle between
// files in `src/lib/` passes the tests but breaks the production build.

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The signed-in person whose action makes the emails. Written on each log row (`caused_by`), and what their share of the day is counted by. */
export type CausedBy = { id: string; role: "nurse" | "agency" | "admin" };

async function peopleById(tx: Tx, ids: string[]): Promise<Map<string, Person>> {
  const found = await tx.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, ids));
  return new Map(found.map((person) => [person.id, person]));
}

const need = (people: Map<string, Person>, id: string): Person => {
  const person = people.get(id);
  if (!person) throw new Error("recipient missing");
  return person;
};

/** Any number: it only has to be the same everywhere, so two notifications at once count the day's sends one after the other. */
const SEND_COUNT_LOCK = 8_017_001;

/**
 * Runs `build` and writes what it returns, all in a savepoint that can fail without touching the caller's transaction.
 * Returns the rows that are to be sent once the response is out (`sendAfterResponse`), each already written as `held` with
 * reason `sending`. An empty list when nothing is sent, or when the savepoint failed.
 */
async function quietly(tx: Tx, causedBy: CausedBy, build: (sp: Tx) => Promise<Draft[]>): Promise<PendingSend[]> {
  try {
    return await tx.transaction(async (sp) => {
      const drafts = await build(sp);
      if (drafts.length === 0) return [];
      const config = emailConfig();
      // The daily cap counts what already went to the provider (or waits to) since 00:00 UTC, read under a lock that lasts to the
      // end of the transaction, so two claims at the same moment cannot both take the last slot.
      // A nurse's or an agency's own actions get a share of that cap (B17), counted the same way from the rows they caused.
      let slots = 0;
      let personSlots = Infinity;
      if (config.transport.sends) {
        await sp.execute(sql`select pg_advisory_xact_lock(${SEND_COUNT_LOCK})`);
        const countedToday = and(gte(emailLog.createdAt, sql`(date_trunc('day', timezone('utc', now())) at time zone 'utc')`), or(ne(emailLog.status, "held"), eq(emailLog.reason, SENDING)));
        const [{ used }] = await sp.select({ used: count() }).from(emailLog).where(countedToday);
        slots = Math.max(0, DAILY_SEND_CAP - used);
        if (causedBy.role !== "admin") {
          const [{ usedByPerson }] = await sp.select({ usedByPerson: count() }).from(emailLog).where(and(eq(emailLog.causedBy, causedBy.id), countedToday));
          personSlots = Math.max(0, DAILY_SEND_CAP_PER_PERSON - usedByPerson);
        }
      }
      const plans = drafts.map((draft) => {
        const plan = planDelivery({ to: draft.to.email, toName: draft.to.name, subject: draft.subject, body: draft.body }, config, slots, personSlots);
        if (plan.status === "sending") {
          slots -= 1;
          personSlots -= 1;
        }
        return plan;
      });
      const inserted = await sp
        .insert(emailLog)
        .values(
          drafts.map((draft, i) => ({
            recipientId: draft.to.id,
            recipientAddress: draft.to.email,
            kind: draft.kind,
            subject: draft.subject,
            body: draft.body,
            shiftId: draft.shiftId,
            credentialId: draft.credentialId,
            status: "held" as const,
            reason: plans[i].status === "sending" ? SENDING : plans[i].reason,
            causedBy: causedBy.id,
          })),
        )
        .returning({ id: emailLog.id });
      return inserted.flatMap(({ id }, i) => {
        const plan = plans[i];
        return plan.status === "sending" ? [{ id, plan }] : [];
      });
    });
  } catch (error) {
    // Only the error's kind: a database error's text carries the query's values, which include the message.
    console.error("Email notification not recorded:", pgErrorCode(error) ?? (error instanceof Error ? error.name : "unknown"));
    return [];
  }
}

/** `nurse` claimed `shift`: tell the nurse and the agency. */
export const notifyShiftClaimed = (tx: Tx, shift: Shift, nurse: CausedBy) =>
  quietly(tx, nurse, async (sp) => {
    const people = await peopleById(sp, [nurse.id, shift.agencyId]);
    return claimedDrafts(shift, need(people, nurse.id), need(people, shift.agencyId));
  });

/** `shift` was cancelled by `cancelledBy`: tell the nurse who held it and the agency, except whoever cancelled. */
export const notifyShiftCancelled = (tx: Tx, shift: Shift, reason: CancelReason, previousNurseId: string, cancelledBy: CausedBy) =>
  quietly(tx, cancelledBy, async (sp) => {
    const people = await peopleById(sp, [previousNurseId, shift.agencyId]);
    return cancelledDrafts(shift, reason, need(people, previousNurseId), need(people, shift.agencyId), cancelledBy.id);
  });

/** The admin (`reviewedBy`) reviewed a credential: tell its nurse. */
export const notifyCredentialReviewed = (tx: Tx, credentialId: string, decision: "approved" | "rejected", reviewedBy: CausedBy) =>
  quietly(tx, reviewedBy, async (sp) => {
    const [credential] = await sp
      .select({ id: credentials.id, nurseId: credentials.nurseId, expiresOn: credentials.expiresOn })
      .from(credentials)
      .where(eq(credentials.id, credentialId));
    if (!credential) throw new Error("credential missing");
    const people = await peopleById(sp, [credential.nurseId]);
    return [reviewedDraft(credential, decision, need(people, credential.nurseId))];
  });
