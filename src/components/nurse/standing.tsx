"use client";

import { localToday } from "@/lib/client/date-window";
import { fetchList } from "@/lib/client/fetch-list";
import { standingOf, type Credential } from "@/lib/client/nurse";
import { useListData } from "@/components/list/use-list";
import { useNurseSync } from "./sync";

/**
 * The line under the nurse's name, where their credential stands (DESIGN.md "Nurse"). Information only: it never disables a
 * claim button. The server judges each claim on the day of the shift, so what counts is the latest expiry among the approved
 * credentials. The newest expiries come first and the page holds 100, which is far more uploads than one nurse makes.
 */
export function Standing() {
  const { tick } = useNurseSync();
  const list = useListData<Credential>({
    queryKey: String(tick),
    load: (signal) => fetchList<Credential>("/api/credentials", "credentials", { sort: "-expiresOn", limit: 100 }, signal),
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
          <a href="#credential">Go to Credential</a>
        </span>
      );
    case "none":
      return (
        <span>
          <strong>No approved credential yet.</strong> {standing.pending ? "An upload is waiting for review." : "Upload one below."}{" "}
          <a href="#credential">Go to Credential</a>
        </span>
      );
  }
}
