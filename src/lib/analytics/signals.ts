// Who may be measured (README, "Analytics", "Consent"). Browser signals always win, then the person's own switch, then the
// deployment's default. Pure functions, so they are tested alone.

type Env = Record<string, string | undefined>;

/**
 * The PostHog project key (`NEXT_PUBLIC_POSTHOG_KEY`), or undefined when analytics is off. It is read when a request is served, from the
 * `env` that is passed in, never as a literal `process.env.NEXT_PUBLIC_...` (which Next would freeze into the build). So the page, the
 * browser and the server all see the key the running app was started with, and the same build can run with and without one.
 */
export const posthogKey = (env: Env = process.env): string | undefined => env.NEXT_PUBLIC_POSTHOG_KEY?.trim() || undefined;

/**
 * `Sec-GPC: 1` (Global Privacy Control) or `DNT: 1` (Do Not Track) on the request. Either one means "do not measure me", and nothing is
 * sent whatever the person's own switch says.
 */
export function privacySignal(headers: Pick<Headers, "get">): boolean {
  return headers.get("sec-gpc")?.trim() === "1" || headers.get("dnt")?.trim() === "1";
}

/**
 * `ANALYTICS_REQUIRE_CONSENT`: when on, nobody is measured until they turn "Don't measure my use" off (opt-in, for the European
 * Union). Off by default (the US way: measured unless the person opts out).
 */
export function consentRequired(env: Env = process.env): boolean {
  return ["1", "true", "yes", "on"].includes((env.ANALYTICS_REQUIRE_CONSENT ?? "").trim().toLowerCase());
}

/**
 * Whether a person is opted out. `choice` is what they set (`true`, `false`), or null when they never did: then the deployment's
 * default decides (measured, or not measured when consent is required).
 */
export const isOptedOut = (choice: boolean | null | undefined, required: boolean): boolean => choice ?? required;
