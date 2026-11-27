import { createHmac } from "node:crypto";

// The name PostHog knows a person or an agency by (README, "Analytics"). HMAC-SHA256 of the id with a server secret, in hex, cut to
// 32 characters. The same id always gives the same pseudonym, so a person's events join up, but PostHog never holds the real id, and
// without the secret nobody can go from a pseudonym back to an id or check a guess (our ids are guessable, such as `nurse-1`).
// A different prefix per kind, so an agency's group key can never equal a person's pseudonym. Node only (the browser never computes one).

/** Short secrets are refused: our ids are guessable, so a weak secret would make the pseudonyms reversible. */
export const MIN_SECRET_LENGTH = 32;

type Env = Record<string, string | undefined>;

/** `ANALYTICS_ID_SECRET`, or undefined when it is missing or too short. With none, nobody is identified. */
export function analyticsSecret(env: Env = process.env): string | undefined {
  const value = env.ANALYTICS_ID_SECRET;
  return value && value.length >= MIN_SECRET_LENGTH ? value : undefined;
}

function pseudonym(kind: "user" | "agency", id: string, env: Env): string | undefined {
  const secret = analyticsSecret(env);
  if (!secret) return undefined;
  return createHmac("sha256", secret).update(`${kind}:${id}`).digest("hex").slice(0, 32);
}

/** The pseudonym of a signed-in person, or undefined when there is no secret. */
export const userPseudonym = (userId: string, env: Env = process.env) => pseudonym("user", userId, env);

/** The `agency` group key for an agency id (an agency is also a user, so this is not the same as its own pseudonym). */
export const agencyPseudonym = (agencyId: string, env: Env = process.env) => pseudonym("agency", agencyId, env);
