"use client";

import type { ReactNode } from "react";
import { homeFor, type Role } from "@/lib/client/session";
import { useSession } from "./session";

/**
 * The head of a role's page: the title (the person's or agency's name, the admin's "All agencies") and their id.
 * F2, F3 and F4 put their sections under it. The page itself is guarded by `AppShell`.
 */
export function RolePage({ role, children }: { role: Role; children?: ReactNode }) {
  const { user } = useSession();
  if (!user || user.role !== role) return null;
  return (
    <>
      <div className="page-head">
        <h1>{role === "admin" ? "All agencies" : user.name}</h1>
        <p className="facts">
          <span className="mono">{user.id}</span>
          <span className="muted">{homeFor(role)}</span>
        </p>
      </div>
      {children}
    </>
  );
}
