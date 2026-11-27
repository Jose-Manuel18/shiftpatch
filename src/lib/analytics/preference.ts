import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { audit } from "../audit";
import { agencyPseudonym, userPseudonym } from "./pseudonym";
import { consentRequired, isOptedOut, privacySignal } from "./signals";

// One person's analytics switch, as `GET` and `PUT /api/me/analytics` answer it (README, "Analytics", "Consent").

export type Preference = {
  /** True when this person is not measured: they switched it off, or never switched it on while consent is required. */
  optOut: boolean;
  /** What PostHog calls this person, or null when they are opted out, a browser privacy signal is on, or there is no secret. */
  analyticsId: string | null;
  /** The `agency` group key of an agency user (its own pseudonym as a group), under the same conditions. Null for everyone else. */
  agencyGroup: string | null;
};

type Person = { id: string; role: string };

function describe(person: Person, choice: boolean | null, signal: boolean): Preference {
  const optOut = isOptedOut(choice, consentRequired());
  const measured = !optOut && !signal;
  return {
    optOut,
    analyticsId: measured ? (userPseudonym(person.id) ?? null) : null,
    agencyGroup: measured && person.role === "agency" ? (agencyPseudonym(person.id) ?? null) : null,
  };
}

/** The stored choice of a person, or `undefined` when there is no such person. */
async function storedChoice(id: string, executor: Pick<Db, "select"> = db): Promise<{ choice: boolean | null } | undefined> {
  const [row] = await executor.select({ choice: users.analyticsOptOut }).from(users).where(eq(users.id, id)).limit(1);
  return row;
}

export async function readPreference(request: Request, person: Person): Promise<Preference | undefined> {
  const row = await storedChoice(person.id);
  return row && describe(person, row.choice, privacySignal(request.headers));
}

/** Saves the switch and writes the audit row in the same transaction (AGENTS.md rule 33). */
export async function savePreference(request: Request, person: Person, optOut: boolean): Promise<Preference | undefined> {
  const saved = await db.transaction(async (tx) => {
    const [row] = await tx.update(users).set({ analyticsOptOut: optOut }).where(eq(users.id, person.id)).returning({ id: users.id });
    if (!row) return false;
    await audit({ actorId: person.id, action: "me.analytics", outcome: "ok", detail: { optOut } }, tx);
    return true;
  });
  return saved ? describe(person, optOut, privacySignal(request.headers)) : undefined;
}
