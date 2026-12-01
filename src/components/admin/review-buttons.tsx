"use client";

// "Approve" and "Reject" for one credential: in a row of the Credentials list, in the preview dialog and on the credential's page.

import { useState } from "react";
import { api } from "@/lib/client/api";
import { REVIEW_MESSAGES, type ReviewDecision } from "@/lib/client/admin";
import { useAction } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";

/** "Approve" and "Reject": one click each, no dialog. Success is a fixed line, a refusal is the server's own words. */
export function ReviewButtons({ id, nurse, onDone }: { id: string; nurse: string; onDone: (id: string, ok: boolean) => void }) {
  const { run, busy, active } = useAction();
  const [deciding, setDeciding] = useState<ReviewDecision | undefined>();

  async function review(decision: ReviewDecision) {
    if (active()) return;
    setDeciding(decision);
    const result = await run(() => api.post(`/api/credentials/${id}/review`, { decision }), REVIEW_MESSAGES[decision]);
    onDone(id, result !== undefined);
  }

  return (
    <>
      <Button busy={busy && deciding === "approved"} onClick={() => review("approved")} aria-label={`Approve ${id}, ${nurse}`}>
        Approve
      </Button>{" "}
      <Button variant="danger" busy={busy && deciding === "rejected"} onClick={() => review("rejected")} aria-label={`Reject ${id}, ${nurse}`}>
        Reject
      </Button>
    </>
  );
}
