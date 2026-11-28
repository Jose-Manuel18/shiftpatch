import { describe, expect, it } from "vitest";
import {
  guardRoute,
  homeFor,
  initialSession,
  parseUser,
  sessionReducer,
  type SessionState,
  type SessionUser,
} from "@/lib/client/session";

const maria: SessionUser = { id: "nurse-1", name: "Maria Lopez", role: "nurse" };
const sunrise: SessionUser = { id: "agency-a", name: "Sunrise Health Staffing", role: "agency" };
const alex: SessionUser = { id: "admin-1", name: "Alex Kim", role: "admin" };

const signedIn = (user: SessionUser) => ({ status: "signed-in" as const, user });
const signedOut = { status: "signed-out" as const, user: null };

describe("each role's page", () => {
  it("is /nurse, /agency and /admin", () => {
    expect(homeFor("nurse")).toBe("/nurse");
    expect(homeFor("agency")).toBe("/agency");
    expect(homeFor("admin")).toBe("/admin");
  });
});

describe("parseUser", () => {
  it("accepts the shape of /api/me and of the login answer's user", () => {
    expect(parseUser({ id: "nurse-1", name: "Maria Lopez", role: "nurse" })).toEqual(maria);
    expect(parseUser({ id: "x", name: "Y", role: "admin", extra: 1 })).toEqual({ id: "x", name: "Y", role: "admin" });
  });

  it("rejects anything else", () => {
    for (const bad of [null, undefined, "nurse", 3, {}, { id: "a", name: "b" }, { id: "a", name: "b", role: "owner" }, { id: 1, name: "b", role: "nurse" }]) {
      expect(parseUser(bad)).toBeUndefined();
    }
  });
});

describe("routing by role", () => {
  it("always shows the form at /, signed in or not (rule 32)", () => {
    for (const session of [signedOut, signedIn(maria), signedIn(sunrise), signedIn(alex), { status: "loading" as const, user: null }]) {
      expect(guardRoute("/", session)).toEqual({ kind: "allow" });
    }
  });

  it("waits while the session is being checked or unreachable, so nobody is bounced before Retry shows", () => {
    expect(guardRoute("/admin", { status: "loading", user: null })).toEqual({ kind: "wait" });
    expect(guardRoute("/admin", { status: "unreachable", user: null })).toEqual({ kind: "wait" });
  });

  it("sends a signed-out visit to a role page back to /", () => {
    for (const path of ["/nurse", "/agency", "/admin", "/shifts/shift-1", "/nurses/nurse-1", "/agencies/agency-a"]) {
      expect(guardRoute(path, signedOut)).toEqual({ kind: "redirect", to: "/" });
    }
  });

  it("sends a visit to the wrong role's page to the person's own", () => {
    expect(guardRoute("/admin", signedIn(maria))).toEqual({ kind: "redirect", to: "/nurse" });
    expect(guardRoute("/agency", signedIn(maria))).toEqual({ kind: "redirect", to: "/nurse" });
    expect(guardRoute("/nurse", signedIn(sunrise))).toEqual({ kind: "redirect", to: "/agency" });
    expect(guardRoute("/admin", signedIn(sunrise))).toEqual({ kind: "redirect", to: "/agency" });
    expect(guardRoute("/nurse", signedIn(alex))).toEqual({ kind: "redirect", to: "/admin" });
    expect(guardRoute("/agency", signedIn(alex))).toEqual({ kind: "redirect", to: "/admin" });
  });

  it("lets each role into its own page", () => {
    expect(guardRoute("/nurse", signedIn(maria))).toEqual({ kind: "allow" });
    expect(guardRoute("/agency", signedIn(sunrise))).toEqual({ kind: "allow" });
    expect(guardRoute("/admin", signedIn(alex))).toEqual({ kind: "allow" });
  });

  it("lets a nurse and the admin open a credential, and sends an agency to its own page", () => {
    expect(guardRoute("/credentials/cred-1", signedIn(maria))).toEqual({ kind: "allow" });
    expect(guardRoute("/credentials/cred-1", signedIn(alex))).toEqual({ kind: "allow" });
    expect(guardRoute("/credentials/cred-1", signedIn(sunrise))).toEqual({ kind: "redirect", to: "/agency" });
  });

  it("lets any signed-in role open a shift", () => {
    for (const user of [maria, sunrise, alex]) expect(guardRoute("/shifts/shift-2", signedIn(user))).toEqual({ kind: "allow" });
  });

  it("keeps nurse and agency records for the admin; their owners go to their own page", () => {
    expect(guardRoute("/nurses/nurse-1", signedIn(alex))).toEqual({ kind: "allow" });
    expect(guardRoute("/agencies/agency-a", signedIn(alex))).toEqual({ kind: "allow" });
    expect(guardRoute("/nurses/nurse-1", signedIn(maria))).toEqual({ kind: "redirect", to: "/nurse" });
    expect(guardRoute("/nurses/nurse-2", signedIn(maria))).toEqual({ kind: "redirect", to: "/nurse" });
    expect(guardRoute("/agencies/agency-a", signedIn(sunrise))).toEqual({ kind: "redirect", to: "/agency" });
    expect(guardRoute("/agencies/agency-b", signedIn(maria))).toEqual({ kind: "redirect", to: "/nurse" });
  });
});

describe("session restore after a reload", () => {
  it("starts out loading, then takes the answer of /api/me", () => {
    expect(initialSession.status).toBe("loading");
    const restored = sessionReducer(initialSession, { type: "restored", user: maria, epoch: 0 });
    expect(restored).toMatchObject({ status: "signed-in", user: maria });
    expect(sessionReducer(initialSession, { type: "restored", user: null, epoch: 0 })).toMatchObject({ status: "signed-out", user: null });
  });

  it("does not let a slow check undo a sign-in that happened meanwhile", () => {
    // The page opens, the check starts at epoch 0, the person signs in as James before it answers with the old session.
    let state: SessionState = initialSession;
    state = sessionReducer(state, { type: "signed-in", user: { id: "nurse-2", name: "James Cook", role: "nurse" } });
    state = sessionReducer(state, { type: "restored", user: maria, epoch: 0 });
    expect(state.user?.id).toBe("nurse-2");
  });

  it("does not let a slow check undo a sign-out either", () => {
    let state = sessionReducer(initialSession, { type: "restored", user: maria, epoch: 0 });
    const epoch = state.epoch;
    state = sessionReducer(state, { type: "signed-out" });
    state = sessionReducer(state, { type: "restored", user: maria, epoch });
    expect(state).toMatchObject({ status: "signed-out", user: null });
  });

  it("keeps the person at the form when the server cannot be reached, and allows a retry", () => {
    let state = sessionReducer(initialSession, { type: "unreachable", message: "Could not reach the server.", epoch: 0 });
    expect(state).toMatchObject({ status: "unreachable", error: "Could not reach the server." });
    state = sessionReducer(state, { type: "checking" });
    expect(state.status).toBe("loading");
    expect(sessionReducer(state, { type: "restored", user: alex, epoch: 0 })).toMatchObject({ status: "signed-in", user: alex });
  });

  it("ends the session when the server says 401 from anywhere", () => {
    const state = sessionReducer({ status: "signed-in", user: maria, epoch: 3 }, { type: "signed-out" });
    expect(state).toMatchObject({ status: "signed-out", user: null, epoch: 4 });
  });
});
