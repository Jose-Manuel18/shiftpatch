"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { linkFor, type RecordKind } from "@/lib/client/links";
import { useSession } from "@/components/shell/session";

/**
 * A link to a record's page where the viewer may open it, plain text where not (DESIGN.md "Record pages"). Used for an
 * agency's name, which every shift carries, so no directory request is needed.
 */
export function RecordLink({ kind, id, children }: { kind: RecordKind; id: string; children: ReactNode }) {
  const { user } = useSession();
  const href = linkFor(kind, id, user?.role);
  return href ? <Link href={href}>{children}</Link> : <>{children}</>;
}
