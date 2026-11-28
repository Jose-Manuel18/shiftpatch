"use client";

// The "Don't measure my use" switch on `/privacy` (task I7), and the way back from that page. The switch is the signed-in person's own,
// kept on the server (`PUT /api/me/analytics`), so it follows them to every browser. A browser privacy signal is shown, not hidden:
// it wins over the switch, and the page says so.

import Link from "next/link";
import { useState } from "react";
import { homeFor } from "@/lib/client/session";
import { Banner, useAction } from "@/components/ui/banner";
import { useAnalyticsPreference } from "./analytics";
import { useSession } from "./session";

export function PrivacyBack() {
  const { user } = useSession();
  return user ? <Link href={homeFor(user.role)}>Back to your page</Link> : <Link href="/">Back to sign in</Link>;
}

export function PrivacySwitch() {
  const { status, user } = useSession();
  const { preference, signal, requireConsent, save } = useAnalyticsPreference();
  const { run, busy, active } = useAction();
  // The box moves the moment it is clicked and goes back if the server refuses, so it never looks unchanged after a click.
  const [asked, setAsked] = useState<boolean | undefined>();

  const change = async (optOut: boolean) => {
    if (active()) return;
    setAsked(optOut);
    await run(() => save(optOut), optOut ? "Your use is not measured" : "Your use is measured");
    setAsked(undefined);
  };

  let control;
  if (status === "loading") control = <p className="muted" role="status">Checking your session</p>;
  else if (status === "unreachable") control = <p className="muted">The server could not be reached, so your setting cannot be shown.</p>;
  else if (!user)
    control = (
      <p className="muted">
        <Link href="/">Sign in</Link> to change this setting. It is kept on your account.
      </p>
    );
  else if (preference === "pending") control = <p className="muted" role="status">Checking your setting</p>;
  else if (preference === "failed") control = <p className="muted">Your setting could not be read. Reload the page to try again.</p>;
  else
    control = (
      <label className="privacy-check">
        <input type="checkbox" name="optOut" checked={asked ?? preference.optOut} aria-busy={busy || undefined} onChange={(event) => void change(event.currentTarget.checked)} />
        <span>Don&rsquo;t measure my use</span>
      </label>
    );

  return (
    <div className="privacy-switch">
      <Banner />
      {control}
      {user && requireConsent && <p className="muted">Measuring is off until you allow it here. Turn the switch off to allow it.</p>}
      {signal && <p className="muted">Your browser is sending Global Privacy Control or Do Not Track, so nothing is sent from this browser, whatever this switch says.</p>}
    </div>
  );
}
