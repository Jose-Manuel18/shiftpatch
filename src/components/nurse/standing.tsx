"use client";

import { localToday } from "@/lib/client/date-window";
import { fetchList } from "@/lib/client/fetch-list";
import { standingOf } from "@/lib/client/nurse";
import type { Credential } from "@/lib/client/types";
import { useListData } from "@/components/list/use-list";
import { usePageSync } from "@/components/list/sync";

/**
 * The line under the nurse's name, where their credential stands (DESIGN.md "Nurse"). Information only: it never disables a
 * claim button. The server judges each claim on the day of the shift, so what counts is the latest expiry among the approved
 * credentials. The newest expiries come first and the page holds 100, which is far more uploads than one nurse makes.
 */
export function Standing({ nurseId, anchor = "#credential" }: { nurseId?: string; anchor?: string } = {}) {
  const { tick } = usePageSync();
  // On the nurse's own page the route is scoped by the session. The admin, on a nurse's record page, names the nurse.
  const own = nurseId === undefined;
  const list = useListData<Credential>({
    queryKey: JSON.stringify(nurseId ?? "own"),
    refreshKey: tick,
    load: (signal) => fetchList<Credential>("/api/credentials", "credentials", { sort: "-expiresOn", limit: 100, nurseId }, signal),
  });

  // Nothing is said until the server has answered. A failed answer leaves the line out: the Credential section says why.
  if (!list.hasLoaded) return null;
  const standing = standingOf(list.rows, localToday());

  switch (standing.kind) {
    case "approved":
      return (
        <span>
          <strong>Credential approved.</strong> It covers shifts dated through <span className="mono">{standing.through}</span>.
        </span>
      );
    case "expired":
      return (
        <span>
          <strong>Credential expired on <span className="mono">{standing.on}</span>.</strong> Claims for later shifts are refused until an admin approves a new one.{" "}
          <a href={anchor}>Go to Credential</a>
        </span>
      );
    case "none":
      return (
        <span>
          <strong>No approved credential yet.</strong> {standing.pending ? "An upload is waiting for review." : own ? "Upload one below." : "No upload is waiting for review."}{" "}
          <a href={anchor}>Go to Credential</a>
        </span>
      );
  }
}
