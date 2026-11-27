"use client";

import type { ReactNode } from "react";
import { homeFor, type Role } from "@/lib/client/session";
import { useSession } from "./session";

/**
 * The head of a role's page: the title (the person's or agency's name, the admin's "All agencies") and their id.
 * F2, F3 and F4 put their sections under it. `note` replaces the faded address with the page's own line ("Updated 14:09:41"),
 * and `onPage` is the row of links under the title that scroll to each section. The page itself is guarded by `AppShell`.
 */
export function RolePage({ role, note, onPage, children }: { role: Role; note?: ReactNode; onPage?: { id: string; label: string }[]; children?: ReactNode }) {
  const { user } = useSession();
  if (!user || user.role !== role) return null;
  return (
    <>
      <div className="page-head">
        <h1>{role === "admin" ? "All agencies" : user.name}</h1>
        <p className="facts">
          <span className="mono">{user.id}</span>
          {note ?? <span className="muted">{homeFor(role)}</span>}
        </p>
        {onPage && (
          <nav className="onpage" aria-label="On this page">
            {onPage.map((link) => (
              <a key={link.id} href={`#${link.id}`}>
                {link.label}
              </a>
            ))}
          </nav>
        )}
      </div>
      {children}
    </>
  );
}
