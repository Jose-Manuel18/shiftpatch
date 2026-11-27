import { eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { credentials, emailLog, users } from "@/db/schema";
import { pgErrorCode } from "../http";
import type { Shift } from "../shifts";
import { cancelledDrafts, claimedDrafts, reviewedDraft, type CancelReason, type Draft, type Person } from "./messages";
import { deliver } from "./transport";

// The three places a notification starts (B8): a claim, a cancel and a credential review. Each is called by its route right
// after the change succeeded, with the change's own transaction, so a log row exists only for a change that happened. A
// notification must never fail the action or change its answer: the work runs in a savepoint, so if anything in it fails
// (a missing recipient, a refused insert) only the log rows are rolled back and the change goes on to commit.
//
// Imports stay one way (routes import this file, never the reverse), and `../shifts` is a type import only: a cycle between
// files in `src/lib/` passes the tests but breaks the production build.

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

async function peopleById(tx: Tx, ids: string[]): Promise<Map<string, Person>> {
  const found = await tx.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, ids));
  return new Map(found.map((person) => [person.id, person]));
}

const need = (people: Map<string, Person>, id: string): Person => {
  const person = people.get(id);
  if (!person) throw new Error("recipient missing");
  return person;
};

/** Runs `build` and writes what it returns, all in a savepoint that can fail without touching the caller's transaction. */
async function quietly(tx: Tx, build: (sp: Tx) => Promise<Draft[]>): Promise<void> {
  try {
    await tx.transaction(async (sp) => {
      const drafts = await build(sp);
      if (drafts.length === 0) return;
      const rows = await Promise.all(
        drafts.map(async (draft) => {
          const delivery = await deliver({ to: draft.to.email, toName: draft.to.name, subject: draft.subject, body: draft.body });
          return {
            recipientId: draft.to.id,
            recipientAddress: draft.to.email,
            kind: draft.kind,
            subject: draft.subject,
            body: draft.body,
            shiftId: draft.shiftId,
            credentialId: draft.credentialId,
            status: delivery.status,
            reason: "reason" in delivery ? delivery.reason : null,
          };
        }),
      );
      await sp.insert(emailLog).values(rows);
    });
  } catch (error) {
    // Only the error's kind: a database error's text carries the query's values, which include the message.
    console.error("Email notification not recorded:", pgErrorCode(error) ?? (error instanceof Error ? error.name : "unknown"));
  }
}

/** A nurse claimed `shift`: tell the nurse and the agency. */
export const notifyShiftClaimed = (tx: Tx, shift: Shift, nurseId: string) =>
  quietly(tx, async (sp) => {
    const people = await peopleById(sp, [nurseId, shift.agencyId]);
    return claimedDrafts(shift, need(people, nurseId), need(people, shift.agencyId));
  });

/** `shift` was cancelled by `cancelledBy`: tell the nurse who held it and the agency, except whoever cancelled. */
export const notifyShiftCancelled = (tx: Tx, shift: Shift, reason: CancelReason, previousNurseId: string, cancelledBy: string) =>
  quietly(tx, async (sp) => {
    const people = await peopleById(sp, [previousNurseId, shift.agencyId]);
    return cancelledDrafts(shift, reason, need(people, previousNurseId), need(people, shift.agencyId), cancelledBy);
  });

/** The admin reviewed a credential: tell its nurse. */
export const notifyCredentialReviewed = (tx: Tx, credentialId: string, decision: "approved" | "rejected") =>
  quietly(tx, async (sp) => {
    const [credential] = await sp
      .select({ id: credentials.id, nurseId: credentials.nurseId, expiresOn: credentials.expiresOn })
      .from(credentials)
      .where(eq(credentials.id, credentialId));
    if (!credential) throw new Error("credential missing");
    const people = await peopleById(sp, [credential.nurseId]);
    return [reviewedDraft(credential, decision, need(people, credential.nurseId))];
  });
