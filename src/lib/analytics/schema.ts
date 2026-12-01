// The words an analytics event may carry, shared by the browser (`src/lib/client/analytics.ts`) and the server
// (`./server.ts`). No imports, so both can load it. Every value is checked against a fixed list or a number range: a name, an
// email, an id of a person or a record, a file name or any free text cannot pass a check here (README, "Analytics").

export type Validator = (value: unknown) => boolean;

export const oneOf =
  (allowed: readonly string[]): Validator =>
  (value) =>
    typeof value === "string" && allowed.includes(value);

/** The one thing an event says about a person: the role of whoever did it. */
export const ROLES: readonly string[] = ["nurse", "agency", "admin"];
export const CANCEL_REASONS: readonly string[] = ["no-show", "advance"];
export const THEMES: readonly string[] = ["system", "light", "dark"];
export const LISTS: readonly string[] = ["timesheets", "audit_log"];
export const RESULTS: readonly string[] = ["approved", "rejected"];

export const isRole = oneOf(ROLES);
export const httpStatus: Validator = (value) => typeof value === "number" && Number.isInteger(value) && value >= 400 && value <= 599;

/**
 * A pseudonym (`./pseudonym.ts`): 32 hex characters, the start of an HMAC. A real id such as `nurse-1`, a name or an email does not match.
 * Also the only shape of person or group key the browser may send.
 */
export const isPseudonym: Validator = (value) => typeof value === "string" && /^[0-9a-f]{32}$/.test(value);

/** PostHog's own random visitor ids (a UUID, with or without dashes) and our pseudonyms. Nothing else is a valid `distinct_id`. */
export const isVisitorId: Validator = (value) => typeof value === "string" && /^[0-9a-f-]{32,36}$/i.test(value);

/**
 * The events the server sends, and the properties each may carry. Every one carries `role` (the actor's). The business events are
 * sent from the server only, after the change was saved, so the browser has no copy of them (nothing counts twice).
 */
export const SERVER_SCHEMA = {
  signed_in: { role: isRole },
  shift_claimed: { role: isRole },
  claim_refused: { role: isRole, status: httpStatus },
  shift_cancelled: { role: isRole, reason: oneOf(CANCEL_REASONS) },
  shift_posted: { role: isRole },
  shift_deleted: { role: isRole },
  credential_uploaded: { role: isRole },
  credential_reviewed: { role: isRole, result: oneOf(RESULTS) },
} as const satisfies Record<string, Record<string, Validator>>;

export type ServerEventName = keyof typeof SERVER_SCHEMA;
