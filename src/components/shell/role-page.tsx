"use client";

import type { ReactNode } from "react";
import { homeFor, type Role } from "@/lib/client/session";
import { useSession } from "./session";

/**
 * The head of a role's page: the title (the person's or agency's name, the admin's "All agencies") and their id.
 * F2, F3 and F4 put their sections under it. The page itself is guarded by `AppShell`. `facts` replaces the address hint with
 * the page's own line (where the nurse's credential stands, when the lists were updated), and `nav` is the bar of links to the
 * page's sections (`SectionLinks`). It sits outside the head, so it can stay pinned for the whole page.
 */
export function RolePage({ role, facts, nav, children }: { role: Role; facts?: ReactNode; nav?: ReactNode; children?: ReactNode }) {
  const { user } = useSession();
  if (!user || user.role !== role) return null;
  return (
    <>
      <div className="page-head">
        <h1>{role === "admin" ? "All agencies" : user.name}</h1>
        <p className="facts">
          <span className="mono">{user.id}</span>
          {facts ?? <span className="muted">{homeFor(role)}</span>}
        </p>
      </div>
      {nav}
      {children}
    </>
  );
}
