// Who is signed in, and where each person belongs. No React in this file, so it is tested alone.
// The server decides who someone is (`GET /api/me`, from the session cookie). The browser only remembers the answer.

export type Role = "nurse" | "agency" | "admin";
export type SessionUser = { id: string; name: string; role: Role };

const ROLES: readonly Role[] = ["nurse", "agency", "admin"];

/** Each role's own page. */
export const homeFor = (role: Role): string => `/${role}`;

/** The user out of an `/api/me` or login answer, or undefined when it is not that shape. */
export function parseUser(value: unknown): SessionUser | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { id, name, role } = value as Record<string, unknown>;
  if (typeof id !== "string" || typeof name !== "string" || !ROLES.some((known) => known === role)) return undefined;
  return { id, name, role: role as Role };
}

export type SessionState = {
  status: "loading" | "signed-in" | "signed-out" | "unreachable";
  user: SessionUser | null;
  /** The server could not be reached when the session was checked. Shown with "Try again". */
  error?: string;
  /** Goes up on every sign-in and sign-out, so a slower session check cannot undo them. */
  epoch: number;
};

export const initialSession: SessionState = { status: "loading", user: null, epoch: 0 };

export type SessionAction =
  | { type: "restored"; user: SessionUser | null; epoch: number }
  | { type: "unreachable"; message: string; epoch: number }
  | { type: "checking" }
  | { type: "signed-in"; user: SessionUser }
  | { type: "signed-out" };

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "restored":
      // A check that started before a sign-in or sign-out must not overwrite it: the person already moved on.
      if (action.epoch !== state.epoch) return state;
      return action.user ? { status: "signed-in", user: action.user, epoch: state.epoch } : { status: "signed-out", user: null, epoch: state.epoch };
    case "unreachable":
      if (action.epoch !== state.epoch) return state;
      return { status: "unreachable", user: null, error: action.message, epoch: state.epoch };
    case "checking":
      return state.status === "unreachable" ? { status: "loading", user: null, epoch: state.epoch } : state;
    case "signed-in":
      return { status: "signed-in", user: action.user, epoch: state.epoch + 1 };
    case "signed-out":
      return { status: "signed-out", user: null, epoch: state.epoch + 1 };
  }
}

export type Guard = { kind: "wait" } | { kind: "allow" } | { kind: "redirect"; to: string };

/**
 * What to do with a visit, from DESIGN.md section 7 "Addresses". `/` always shows the form (AGENTS.md rule 32), even to
 * someone signed in. Everyone else is sent to `/` when signed out, and to their own page when the page is not theirs.
 */
export function guardRoute(pathname: string, session: Pick<SessionState, "status" | "user">): Guard {
  const [first] = pathname.split("/").filter(Boolean);
  if (first === undefined) return { kind: "allow" };
  if (session.status === "loading" || session.status === "unreachable") return { kind: "wait" };
  const { user } = session;
  if (!user) return { kind: "redirect", to: "/" };

  // A role page belongs to its role.
  if (ROLES.some((role) => role === first)) return first === user.role ? { kind: "allow" } : { kind: "redirect", to: homeFor(user.role) };

  // Record pages (task F5). A shift is for any role. A nurse or an agency record is the admin's; a nurse or an agency who opens one (their own included) goes to their page.
  // A credential is the nurse's private document: the nurse (the server shows only their own) and the admin. An agency goes home.
  if (first === "credentials") return user.role === "agency" ? { kind: "redirect", to: homeFor(user.role) } : { kind: "allow" };
  if (first === "nurses" || first === "agencies") {
    if (user.role === "admin") return { kind: "allow" };
    return { kind: "redirect", to: homeFor(user.role) };
  }
  return { kind: "allow" };
}
