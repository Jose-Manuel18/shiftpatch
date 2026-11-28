"use client";

// The frame of every signed-in page: skip link, top bar (wordmark, quick jump, theme, name and role, sign out), the pinned banner,
// and the role guard (DESIGN.md "Addresses"). The top bar scrolls away. Only the banner and each section's bar pin.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { api } from "@/lib/client/api";
import { guardRoute } from "@/lib/client/session";
import { Banner, useAction } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/tag";
import { Wordmark } from "@/components/ui/wordmark";
import { QuickJumpButton, QuickJumpProvider } from "./quick-jump";
import { useSession } from "./session";
import { ThemeControl } from "./theme-control";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const guard = guardRoute(pathname, session);
  const target = guard.kind === "redirect" ? guard.to : undefined;

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (session.status === "unreachable") return <SessionUnreachable />;
  // Nothing of a page shows until the server has said who this is, and nothing shows to someone being sent elsewhere.
  if (guard.kind !== "allow" || !session.user) return <p className="page muted" role="status">Checking your session</p>;

  return (
    <QuickJumpProvider>
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      <TopBar name={session.user.name} role={session.user.role} />
      <Banner pinned />
      <main className="page" id="content" tabIndex={-1}>
        {children}
      </main>
      <footer className="app-foot">
        <Link href="/privacy">Privacy</Link>
      </footer>
    </QuickJumpProvider>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function TopBar({ name, role }: { name: string; role: string }) {
  const router = useRouter();
  const { signedOut } = useSession();
  const { run, busy } = useAction();

  async function signOut() {
    // No banner on success: the sign-in page is the confirmation. A refusal shows the server's words.
    const result = await run(() => api.post("/api/auth/logout"));
    if (result === undefined) return;
    signedOut();
    router.push("/");
  }

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Wordmark />
        <QuickJumpButton />
        <ThemeControl />
        <span className="topbar-sep" aria-hidden="true" />
        <div className="who">
          <span className="avatar" aria-hidden="true">
            {initials(name)}
          </span>
          <span className="who-name">{name}</span>
          <Tag tone="neutral">{role}</Tag>
        </div>
        <Button variant="quiet" busy={busy} onClick={signOut}>
          Sign out
        </Button>
      </div>
    </header>
  );
}

/** The server could not tell us who is signed in. Say so, and offer another try. The sign-in page still works. */
function SessionUnreachable() {
  const { error, recheck } = useSession();
  return (
    <div className="page" role="alert">
      <p><strong>Could not check your session.</strong></p>
      <p className="muted">{error}</p>
      <p style={{ marginTop: "0.75rem", display: "flex", gap: "0.75rem", alignItems: "center" }}>
        <Button onClick={recheck}>Try again</Button>
        <Link href="/">Go to sign in</Link>
      </p>
    </div>
  );
}
