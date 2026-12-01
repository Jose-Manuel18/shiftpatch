"use client";

// F18: "Delete" on an open shift, for the agency that owns it and the admin (DESIGN.md "Deleting a shift"). Unlike claim and cancel
// (one click, rule 32), a delete cannot be undone from the screen, so it takes two: "Delete" turns into "Delete shift-4?" with
// "Delete" and "Keep". "Keep", Escape, or leaving the row puts it back. The banner then shows "Shift deleted" or the server's exact
// words (a nurse may have claimed it a moment before). A filled shift has no Delete: it is cancelled first, so the nurse is told.

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { useAction } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";

type Props = {
  shiftId: string;
  /** The delete finished, whichever way. The list refreshes so the row shows the truth. */
  onDone: (shiftId: string, deleted: boolean) => void;
};

export function DeleteShiftButton({ shiftId, onDone }: Props) {
  const { run, busy, active } = useAction();
  const [asking, setAsking] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (asking) confirmRef.current?.focus();
    else if (returnFocus.current) startRef.current?.focus();
    returnFocus.current = false;
  }, [asking]);

  function keep() {
    returnFocus.current = true;
    setAsking(false);
  }

  async function remove() {
    if (active()) return;
    const result = await run(() => api.delete(`/api/shifts/${shiftId}`), "Shift deleted");
    setAsking(false);
    onDone(shiftId, result !== undefined);
  }

  if (!asking) {
    return (
      <Button ref={startRef} variant="danger" aria-label={`Delete ${shiftId}`} onClick={() => setAsking(true)}>
        Delete
      </Button>
    );
  }

  return (
    <span
      className="delete-ask"
      role="group"
      aria-label={`Delete ${shiftId}?`}
      onKeyDown={(event) => {
        if (event.key === "Escape") keep();
      }}
    >
      <span className="delete-q">
        Delete <span className="mono">{shiftId}</span>?
      </span>
      <Button ref={confirmRef} variant="danger" busy={busy} onClick={remove}>
        Delete
      </Button>
      <Button variant="quiet" onClick={keep}>
        Keep
      </Button>
    </span>
  );
}
