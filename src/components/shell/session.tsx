"use client";

// The signed-in person, for every screen. The browser holds no token: the session is the HttpOnly cookie, and
// `GET /api/me` says who it belongs to after a reload (DESIGN.md "Addresses"). A 401 from any call ends up here too.

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import { api, ApiError } from "@/lib/client/api";
import { initialSession, parseUser, sessionReducer, type SessionState, type SessionUser } from "@/lib/client/session";
import { useBanner } from "@/components/ui/banner";

type SessionApi = SessionState & {
  /** Called by sign-in once the server has set the cookie. */
  signedIn: (user: SessionUser) => void;
  /** Ends the session here. `POST /api/auth/logout` is `signOut` in the top bar. */
  signedOut: () => void;
  /** Asks the server who is signed in, again. Used by "Try again" when the server could not be reached. */
  recheck: () => void;
};

const SessionContext = createContext<SessionApi | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(sessionReducer, initialSession);
  const router = useRouter();
  const banner = useBanner();
  const epoch = useRef(state.epoch);

  useEffect(() => {
    epoch.current = state.epoch;
  }, [state.epoch]);

  // A 401 from any call: the session is gone. Back to sign-in, showing the server's own "Not signed in" there.
  const { error: showError } = banner;
  useEffect(() => {
    api.setUnauthorizedHandler((error: ApiError) => {
      dispatch({ type: "signed-out" });
      showError(error.message, { keepAcrossNav: true });
      router.replace("/");
    });
    return () => api.setUnauthorizedHandler(undefined);
  }, [router, showError]);

  const check = useCallback(async (signal?: AbortSignal) => {
    const started = epoch.current;
    try {
      const { data } = await api.get("/api/me", undefined, { on401: "ignore", signal });
      dispatch({ type: "restored", user: parseUser(data) ?? null, epoch: started });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      // 401 is the normal "nobody is signed in". Anything else means the server could not tell us.
      if (error instanceof ApiError && error.status === 401) dispatch({ type: "restored", user: null, epoch: started });
      else dispatch({ type: "unreachable", message: error instanceof ApiError ? error.message : "Could not check your session.", epoch: started });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void check(controller.signal);
    return () => controller.abort();
  }, [check]);

  const value = useMemo<SessionApi>(
    () => ({
      ...state,
      signedIn: (user) => dispatch({ type: "signed-in", user }),
      signedOut: () => dispatch({ type: "signed-out" }),
      recheck: () => {
        dispatch({ type: "checking" });
        void check();
      },
    }),
    [state, check],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionApi {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession needs a SessionProvider");
  return context;
}
