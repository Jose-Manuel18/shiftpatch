import type { Metadata } from "next";
import { PrivacyBack, PrivacySwitch } from "@/components/shell/privacy-switch";
import { Wordmark } from "@/components/ui/wordmark";
import { consentRequired } from "@/lib/analytics/signals";

export const metadata: Metadata = { title: "Privacy · ShiftPatch" };

// What ShiftPatch measures, what it never does, why, and how to turn it off (task I7). Public: it needs no sign-in, so it can be read
// from the sign-in page. Keep it in step with README, "Analytics". Read on each request, because the consent setting is.
export const dynamic = "force-dynamic";

export default function Privacy() {
  const consent = consentRequired();
  return (
    <main className="privacy" id="content">
      <Wordmark />
      <h1>Privacy</h1>
      <p className="lede">
        ShiftPatch counts how the app is used, so we can fix what is hard to use. This page says what is counted, what never is, and how
        to stop it.
      </p>

      <section aria-labelledby="measured">
        <h2 id="measured">What is measured</h2>
        <ul>
          <li>Which kind of page opens: the sign-in page, your page, or a shift, nurse or agency page. Never which shift, nurse or agency.</li>
          <li>
            That something happened: you signed in, a shift was claimed, a claim was refused (with the refusal&rsquo;s status number), a
            shift was cancelled (with the reason, no-show or advance), a shift was posted, a credential was uploaded, a credential was
            approved or rejected, a list was exported, the quick jump was opened, or the theme changed.
          </li>
          <li>Your role: nurse, agency or admin. Nothing else about you.</li>
        </ul>
      </section>

      <section aria-labelledby="named">
        <h2 id="named">How you are named</h2>
        <p>
          When you are signed in, your counts are filed under a code that ShiftPatch makes from your account with a secret key only it
          holds. The analytics service (PostHog, US cloud) never receives your name, your email or your account id, and cannot turn the
          code back into them. An agency&rsquo;s people and shifts are grouped under a second code made the same way, never under its
          name. A cookie and a local storage entry in your browser keep a random visitor id, so your visits add up.
        </p>
      </section>

      <section aria-labelledby="never">
        <h2 id="never">What is never measured</h2>
        <ul>
          <li>Names, emails, ids of people or records, search text, dates, notes, or anything you type.</li>
          <li>License documents, TB test results, file names or any other health data. None of it is ever sent.</li>
          <li>Screen recordings, clicks, scrolling, heatmaps or surveys. None of them is switched on.</li>
          <li>Your IP address. It is not passed on.</li>
        </ul>
      </section>

      <section aria-labelledby="why">
        <h2 id="why">Why</h2>
        <p>To learn which parts of the app are used, where people are refused, and what to improve. The counts are used for nothing else.</p>
      </section>

      <section aria-labelledby="off">
        <h2 id="off">How to turn it off</h2>
        <p>
          {consent
            ? "Here, nothing is measured about you until you allow it. You can allow it, and take it back, with the switch below."
            : "Use the switch below. It is kept on your account, so it holds on every browser and device. When it is on, nothing is sent for you, not by your browser and not by our server."}
        </p>
        <PrivacySwitch />
        <p>
          Your browser can also say it for you. If it sends Global Privacy Control or Do Not Track, nothing is sent from it, whatever the
          switch says, and you do not need to sign in.{" "}
          {consent
            ? "Before you sign in, nothing is counted."
            : "Before you sign in, ShiftPatch cannot know who you are, so the sign-in page counts its visitors anonymously. Your browser\u2019s setting stops that too."}
        </p>
      </section>

      <p className="foot">
        <PrivacyBack />
      </p>
    </main>
  );
}
