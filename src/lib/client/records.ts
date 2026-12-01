// What a record page loads and says (DESIGN.md "Record pages"): one shift from `GET /api/shifts/:id`, one credential from
// `GET /api/credentials/:id`, one nurse or agency from
// `GET /api/directory?ids=` (the same visibility rules as everywhere: a person the viewer may not see is simply absent, which
// reads as "not found"), and the lines under a shift's title. No React in this file, so the rules are tested alone.

import { ApiError } from "./api";
import { parsePeople, type Person } from "./directory";
import type { Role } from "./session";
import type { CancelReason, Credential, Shift } from "./types";

type Get = (path: string, query?: Record<string, string>) => Promise<{ data: unknown }>;

/** The shift out of a `GET /api/shifts/:id` answer, or undefined when it is not shaped like one. */
export function parseShift(data: unknown): Shift | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const row = data as Record<string, unknown>;
  const text = (key: string) => typeof row[key] === "string";
  const ok = ["id", "agencyId", "agencyName", "role", "date", "startTime", "endTime"].every(text) && (row.status === "open" || row.status === "filled") && (row.claimedBy === null || typeof row.claimedBy === "string");
  return ok ? (data as Shift) : undefined;
}

/** One shift. A 404 is the server's own "Shift not found", thrown as it came so the page can print it. */
export async function fetchShift(id: string, get: Get): Promise<Shift> {
  const { data } = await get(`/api/shifts/${encodeURIComponent(id)}`);
  const shift = parseShift(data);
  if (!shift) throw new ApiError(200, "The server's answer could not be read.");
  return shift;
}

/** The words the page prints when nothing matches. The server's own words win for a shift (it says "Shift not found"). */
export const NOT_FOUND: Record<"nurse" | "agency", string> = { nurse: "Nurse not found", agency: "Agency not found" };

/**
 * One nurse or one agency, from the directory. The directory leaves out an id the viewer may not see and an id that does not
 * exist, so both are a 404 here. A person of the other role is not found either: `/nurses/agency-a` is not a page.
 */
export async function fetchPerson(id: string, role: "nurse" | "agency", get: Get): Promise<Person> {
  const { data } = await get("/api/directory", { ids: id });
  const person = parsePeople(data).find((candidate) => candidate.id === id && candidate.role === role);
  if (!person) throw new ApiError(404, NOT_FOUND[role]);
  return person;
}

/** What a record page shows for an error: not found (the id is wrong or hidden), or a failure to load. */
export const isNotFound = (status: number | undefined): boolean => status === 404;

// ---------- The shift page's lines ----------

type LatestCancellation = { reason: CancelReason; previousNurseId: string };

const REASON_PHRASE: Record<CancelReason, string> = { "no-show": "a no-show", advance: "a cancel with advance notice" };

/** "LPN at Sunrise Health Staffing." and, for an open shift a cancel reopened, "Open again after a no-show." */
export function shiftSubtitle(shift: Pick<Shift, "role" | "agencyName" | "status">, latest: LatestCancellation | undefined): string {
  const base = `${shift.role} at ${shift.agencyName}.`;
  return shift.status === "open" && latest ? `${base} Open again after ${REASON_PHRASE[latest.reason]}.` : base;
}

/** Who holds the shift: the nurse now, or nobody (and who held it last, when a cancel is on record). */
export type Holder = { kind: "held"; id: string } | { kind: "last"; id: string } | { kind: "nobody" };

export function holderOf(shift: Pick<Shift, "claimedBy">, latest: LatestCancellation | undefined): Holder {
  if (shift.claimedBy) return { kind: "held", id: shift.claimedBy };
  return latest ? { kind: "last", id: latest.previousNurseId } : { kind: "nobody" };
}

/** What the shift page's pinned bar offers this viewer (DESIGN.md "Record pages", shift, item 1). */
export type ShiftAction =
  /** A nurse, on an open shift. */
  | { kind: "claim" }
  /** The nurse who holds it (reason preset to `advance`), its agency, or the admin. */
  | { kind: "cancel"; preset: CancelReason | undefined }
  /** Nothing to do, and a plain sentence says why. */
  | { kind: "none"; text: string };

export function shiftAction(shift: Pick<Shift, "status" | "agencyId" | "claimedBy">, viewer: { id: string; role: Role }): ShiftAction {
  if (viewer.role === "nurse") {
    if (shift.status === "open") return { kind: "claim" };
    if (shift.claimedBy === viewer.id) return { kind: "cancel", preset: "advance" };
    return { kind: "none", text: "Another nurse holds this shift." };
  }
  if (viewer.role === "agency" && shift.agencyId !== viewer.id) return { kind: "none", text: "This shift belongs to another agency." };
  if (shift.status === "filled") return { kind: "cancel", preset: undefined };
  return { kind: "none", text: "Nobody holds this shift. Any nurse with a valid credential can claim it." };
}

/** F18: an open shift can be deleted by the agency that owns it and by the admin. A filled one is cancelled first. */
export const canDeleteShift = (shift: Pick<Shift, "status" | "agencyId">, viewer: { id: string; role: Role }): boolean =>
  shift.status === "open" && (viewer.role === "admin" || (viewer.role === "agency" && shift.agencyId === viewer.id));

/** The audit log page's address searched for this shift: the admin's link under the title. */
export const auditHref = (shiftId: string): string => `/admin?${new URLSearchParams({ "audit.q": shiftId }).toString()}#audit-log`;

// ---------- The credential page ----------

const CREDENTIAL_STATUSES = ["pending", "approved", "rejected"];

/** The credential out of a `GET /api/credentials/:id` answer, or undefined when it is not shaped like one. */
export function parseCredential(data: unknown): Credential | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const row = data as Record<string, unknown>;
  const text = (key: string) => typeof row[key] === "string";
  const ok =
    ["id", "nurseId", "nurseName", "expiresOn", "createdAt"].every(text) &&
    CREDENTIAL_STATUSES.includes(row.status as string) &&
    typeof row.hasFile === "boolean" &&
    (row.fileName === null || typeof row.fileName === "string");
  return ok ? (data as Credential) : undefined;
}

/**
 * One credential. A nurse gets 403 for a credential that is not theirs and for one that does not exist (AGENTS.md rule 54), so
 * the page reads both, and the admin's 404, as the same "not found": it never says whether someone else's credential exists.
 */
export async function fetchCredential(id: string, get: Get): Promise<Credential> {
  let data: unknown;
  try {
    ({ data } = await get(`/api/credentials/${encodeURIComponent(id)}`));
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) throw new ApiError(404, "Credential not found");
    throw error;
  }
  const credential = parseCredential(data);
  if (!credential) throw new ApiError(200, "The server's answer could not be read.");
  return credential;
}

/**
 * The line under a credential's title: whether it lets claims through, and up to which shift date. The server judges a claim on
 * the day of the shift (AGENTS.md rule 43), so an expired credential still covers the shifts dated on or before its expiry.
 * `today` is the device's date, as on the nurse's page: this is information, the server decides.
 */
export function credentialCover(credential: Pick<Credential, "status" | "expiresOn">, today: string): { tone: "ok" | "warn" | "bad"; text: string } {
  if (credential.status === "pending") return { tone: "warn", text: "Waiting for an admin. It allows no claims until it is approved." };
  if (credential.status === "rejected") return { tone: "bad", text: "Rejected. It allows no claims." };
  if (credential.expiresOn < today) return { tone: "bad", text: `Expired on ${credential.expiresOn}. It covers only shifts dated through that day.` };
  return { tone: "ok", text: `Approved. It covers shifts dated through ${credential.expiresOn}.` };
}

/** The file: its name (a private link), or why there is none. Only a seed credential has no file: an upload always carries one. */
export function credentialFile(credential: Pick<Credential, "hasFile" | "fileName">): { kind: "file"; name: string } | { kind: "seed"; text: string } {
  if (credential.hasFile) return { kind: "file", name: credential.fileName ?? "Open file" };
  return { kind: "seed", text: "No file. This credential comes from the seed data, which gives only its expiry date." };
}

/** Who reviewed it and when, or that it waits, or that it came already approved with the seed data (nobody reviewed it here). */
export type CredentialReview =
  | { kind: "waiting" }
  | { kind: "seed" }
  | { kind: "reviewed"; decision: "Approved" | "Rejected"; by: string; at: string | null };

export function credentialReview(credential: Pick<Credential, "status" | "reviewedBy" | "reviewedAt">): CredentialReview {
  if (credential.status === "pending") return { kind: "waiting" };
  if (!credential.reviewedBy) return { kind: "seed" };
  return { kind: "reviewed", decision: credential.status === "approved" ? "Approved" : "Rejected", by: credential.reviewedBy, at: credential.reviewedAt ?? null };
}
