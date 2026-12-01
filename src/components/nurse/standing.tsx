"use client";

import { localToday } from "@/lib/client/date-window";
import { fetchList } from "@/lib/client/fetch-list";
import { standingOf, type Standing as StandingState } from "@/lib/client/nurse";
import type { Credential } from "@/lib/client/types";
import { useListData } from "@/components/list/use-list";
import { usePageSync } from "@/components/list/sync";
import { AlertIcon, CheckIcon } from "@/components/ui/icons";

/**
 * Where a nurse's credential stands (DESIGN.md "Nurse"). Information only: it never disables a claim button. The server
 * judges each claim on the day of the shift, so what counts is the latest expiry among the approved credentials.
 *
 * F20: one small request, not a page of 100 every 15 seconds beside the Credential section's own list: the latest approved
 * credential (`status=approved&sort=-expiresOn&limit=1`) and, in the same answer, how many wait for review (`includeCounts=1`).
 * It stays right for a nurse with any number of rejected uploads, which a page of 100 newest could miss.
 *
 * `undefined` until the server has answered. A failed answer stays `undefined`: the Credential section says why.
 */
export function useStanding(nurseId?: string): StandingState | undefined {
  const { tick } = usePageSync();
  // On the nurse's own page the route is scoped by the session. The admin, on a nurse's record page, names the nurse.
  const list = useListData<Credential>({
    queryKey: JSON.stringify(nurseId ?? "own"),
    refreshKey: tick,
    load: (signal) =>
      fetchList<Credential>("/api/credentials", "credentials", { status: "approved", sort: "-expiresOn", limit: 1, includeCounts: 1, nurseId }, signal),
  });
  return list.hasLoaded ? standingOf(list.rows, localToday(), (list.counts?.pending ?? 0) > 0) : undefined;
}

/** What each standing says, in the same words wherever it shows. `own` is the nurse reading their own page. */
function StandingWords({ standing, own }: { standing: StandingState; own: boolean }) {
  switch (standing.kind) {
    case "approved":
      return (
        <>
          <strong>Credential approved.</strong> It covers shifts dated through <span className="mono">{standing.through}</span>.
        </>
      );
    case "expired":
      return (
        <>
          <strong>
            Credential expired on <span className="mono">{standing.on}</span>.
          </strong>{" "}
          Claims for later shifts are refused until an admin approves a new one.
        </>
      );
    case "none":
      return (
        <>
          <strong>No approved credential yet.</strong> {standing.pending ? "An upload is waiting for review." : own ? "Upload one below." : "No upload is waiting for review."}
        </>
      );
  }
}

/** The line under a nurse's name on the admin's record page: the standing as one sentence, with a link when it needs someone. */
export function Standing({ nurseId, anchor = "#credential" }: { nurseId?: string; anchor?: string } = {}) {
  const standing = useStanding(nurseId);
  if (!standing) return null;
  return (
    <span>
      <StandingWords standing={standing} own={nurseId === undefined} />
      {standing.kind !== "approved" && (
        <>
          {" "}
          <a href={anchor}>Go to Credential</a>
        </>
      )}
    </span>
  );
}

/** On the nurse's own page, a credential in good standing is one quiet line beside the id. */
export function StandingLine({ standing }: { standing: StandingState }) {
  if (standing.kind !== "approved") return null;
  return (
    <span className="standing-ok">
      <CheckIcon />
      <span>
        <StandingWords standing={standing} own />
      </span>
    </span>
  );
}

/**
 * On the nurse's own page, a credential that blocks claims is the first thing under the name: a tinted notice with the way to
 * the Credential section. Red when it expired, as the `expired` tag is. Amber when none is approved yet, as `pending` is.
 */
export function StandingNotice({ standing, anchor = "#credential" }: { standing: StandingState; anchor?: string }) {
  if (standing.kind === "approved") return null;
  return (
    <div className={standing.kind === "expired" ? "standing standing-bad" : "standing standing-warn"}>
      <AlertIcon />
      <p>
        <StandingWords standing={standing} own />
      </p>
      <a className="btn" href={anchor}>
        Go to Credential
      </a>
    </div>
  );
}
