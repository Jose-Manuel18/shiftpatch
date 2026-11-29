"use client";

import type { ReactNode } from "react";
import type { Role } from "@/lib/client/session";
import { useSession } from "./session";

/**
 * The head of a role's page: the title (the person's or agency's name, the admin's "All agencies") and their id.
 * F2, F3 and F4 put their sections under it. The page itself is guarded by `AppShell`. `facts` adds the page's own
 * line (such as when the lists were last fresh), `notice` is something the person must know before anything else
 * (the nurse's blocked credential), and `nav` is the bar of links to the page's sections (`SectionLinks`). It sits
 * outside the head, so it can stay pinned for the whole page.
 */
export function RolePage({ role, facts, notice, nav, children }: { role: Role; facts?: ReactNode; notice?: ReactNode; nav?: ReactNode; children?: ReactNode }) {
  const { user } = useSession();
  if (!user || user.role !== role) return null;
  return (
    <>
      <div className="page-head">
        <h1>{role === "admin" ? "All agencies" : user.name}</h1>
        <p className="facts">
          <span className="mono">{user.id}</span>
          {facts}
        </p>
      </div>
      {notice}
      {nav}
      {children}
    </>
  );
}
