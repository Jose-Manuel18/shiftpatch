// Where an id leads (DESIGN.md "Record pages"). A shift has a page for every role. A credential's page is for nurses (the
// server shows each nurse only their own) and the admin, never an agency. A nurse's and an agency's pages are the admin's: for anyone else the id stays plain text, never a link that would only send them back to their own page
// (`guardRoute` does that too). No React in this file, so the rules are tested alone.

import type { Role } from "./session";

export type RecordKind = "shift" | "credential" | "nurse" | "agency";

const SEGMENT: Record<RecordKind, string> = { shift: "shifts", credential: "credentials", nurse: "nurses", agency: "agencies" };

/** `/shifts/shift-2`. The id is encoded, so an odd id can never change the address. */
export const recordHref = (kind: RecordKind, id: string): string => `/${SEGMENT[kind]}/${encodeURIComponent(id)}`;

/** Whether this role may open a record page of this kind. */
export function canOpen(kind: RecordKind, viewer: Role | undefined): boolean {
  if (kind === "shift") return viewer !== undefined;
  if (kind === "credential") return viewer === "nurse" || viewer === "admin";
  return viewer === "admin";
}

/** The address to link to, or undefined when the viewer may not open it (the screen prints plain text). */
export const linkFor = (kind: RecordKind, id: string, viewer: Role | undefined): string | undefined => (canOpen(kind, viewer) ? recordHref(kind, id) : undefined);

/** The record kind of a directory person. The admin has no page of their own. */
export function kindOfPerson(role: string): RecordKind | undefined {
  if (role === "nurse") return "nurse";
  if (role === "agency") return "agency";
  return undefined;
}
