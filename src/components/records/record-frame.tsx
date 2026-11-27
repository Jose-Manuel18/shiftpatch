"use client";

// The pieces every record page shares (DESIGN.md "Record pages"): a way back to the role page, the states a record can be in
// before it shows (loading, not found, failed), and the title block.

import Link from "next/link";
import type { ReactNode } from "react";
import { homeFor } from "@/lib/client/session";
import { Button } from "@/components/ui/button";
import { BackIcon } from "@/components/ui/icons";
import { useSession } from "@/components/shell/session";
import type { RecordState } from "./use-record";

/** An arrow and the name of the role page: "All agencies" for the admin, the person's own name for anyone else. */
export function BackLink() {
  const { user } = useSession();
  if (!user) return null;
  return (
    <Link className="back" href={homeFor(user.role)}>
      <BackIcon />
      {user.role === "admin" ? "All agencies" : user.name}
    </Link>
  );
}

/** What stands in for a record that has not shown: skeleton lines while it loads, the server's words when it is missing or failed. */
export function RecordGate<T>({ state, subject, children }: { state: RecordState<T>; subject: string; children: (record: T) => ReactNode }) {
  if (state.phase === "ready" && state.record !== undefined) return <>{children(state.record)}</>;
  return (
    <>
      <BackLink />
      {state.phase === "loading" && (
        <div className="record-head" aria-busy="true">
          <span className="skeleton" style={{ width: "12rem", height: "1.5rem" }} />
          <span className="skeleton" style={{ width: "22rem", flexBasis: "100%" }} />
        </div>
      )}
      {state.phase === "missing" && (
        <div className="empty" role="alert">
          <strong>{state.error}</strong>
          <p>No {subject} has this address, or you may not open it.</p>
        </div>
      )}
      {state.phase === "failed" && (
        <div className="empty" role="alert">
          <strong>This {subject} did not load.</strong>
          <p>The server answered: {state.error}</p>
          <Button onClick={state.reload}>Try again</Button>
        </div>
      )}
    </>
  );
}
