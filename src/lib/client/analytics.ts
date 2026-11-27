// Product analytics (PostHog), privacy-safe by construction. No React and no PostHog import in this file, so the rules are
// tested alone. Three layers, each one enough to keep personal data out:
//   1. `track` is the only way to send an event. Every event has a fixed name and fixed, typed properties, so a call site
//      cannot pass a name, an email, an id or a search text by mistake.
//   2. `sanitizeEvent` runs on everything PostHog is about to send (its `before_send`). It drops any event we do not own,
//      rebuilds the properties from an allowlist, checks each value again and reduces the page to a path with placeholders.
//   3. The PostHog settings in `POSTHOG_CONFIG` switch off everything that reads the page: no recording, no autocapture,
//      no heatmaps, no identify, no profiles.
// Nothing is loaded or sent unless `NEXT_PUBLIC_POSTHOG_KEY` is set (`startAnalytics`). README, "Analytics", lists it all.

import type { Role } from "./session";
import type { CancelReason } from "./types";

// ---------- The events ----------

export type ThemeValue = "system" | "light" | "dark";
export type ExportedList = "timesheets" | "audit_log";
export type ReviewResult = "approved" | "rejected";

/** The one property an event may carry about a person: the role of whoever is signed in (never a name, an email or an id). */
const ROLES: readonly string[] = ["nurse", "agency", "admin"];
const CANCEL_REASONS: readonly string[] = ["no-show", "advance"];
const THEMES: readonly string[] = ["system", "light", "dark"];
const LISTS: readonly string[] = ["timesheets", "audit_log"];
const RESULTS: readonly string[] = ["approved", "rejected"];

type Validator = (value: unknown) => boolean;
const oneOf =
  (allowed: readonly string[]): Validator =>
  (value) =>
    typeof value === "string" && allowed.includes(value);
const httpStatus: Validator = (value) => typeof value === "number" && Number.isInteger(value) && value >= 400 && value <= 599;
const smallCount: Validator = (value) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000;

/**
 * Every event we send and the properties it may carry, with the check each value must pass. `role` is on all of them when someone is
 * signed in. The page view is `$pageview`, the one PostHog name we keep, and carries no property of its own (its path is
 * rebuilt from the address by `safePath`).
 */
const SCHEMA = {
  $pageview: {},
  signed_in: { role: oneOf(ROLES) },
  shift_claimed: {},
  claim_refused: { status: httpStatus },
  shift_cancelled: { reason: oneOf(CANCEL_REASONS) },
  shifts_bulk_cancelled: { count: smallCount },
  shift_posted: {},
  credential_uploaded: {},
  credential_reviewed: { result: oneOf(RESULTS) },
  export_downloaded: { list: oneOf(LISTS) },
  quick_jump_opened: {},
  theme_changed: { theme: oneOf(THEMES) },
} as const satisfies Record<string, Record<string, Validator>>;

export type EventName = keyof typeof SCHEMA;

/** What each event carries, spelled out so a call site gets a type error for anything else. */
type EventProps = {
  $pageview: Record<never, never>;
  signed_in: { role: Role };
  shift_claimed: Record<never, never>;
  claim_refused: { status: number };
  shift_cancelled: { reason: CancelReason };
  shifts_bulk_cancelled: { count: number };
  shift_posted: Record<never, never>;
  credential_uploaded: Record<never, never>;
  credential_reviewed: { result: ReviewResult };
  export_downloaded: { list: ExportedList };
  quick_jump_opened: Record<never, never>;
  theme_changed: { theme: ThemeValue };
};

// ---------- The sink: what actually sends ----------

export type Sink = {
  capture: (name: string, properties: Record<string, unknown>) => void;
  reset: () => void;
};

let sink: Sink | undefined;
let viewerRole: Role | undefined;

/** Called once PostHog is ready. Until then, and always when no key is set, every `track` call does nothing. */
export function setSink(next: Sink | undefined): void {
  sink = next;
}

/** The role of whoever is signed in, attached to every later event. `undefined` when nobody is. */
export function setViewerRole(role: Role | undefined): void {
  viewerRole = role;
}

/** The signed-out moment (and a change of person): a fresh anonymous visitor, no role. */
export function resetAnalytics(): void {
  viewerRole = undefined;
  sink?.reset();
}

function send<N extends EventName>(name: N, properties: EventProps[N]): void {
  if (!sink) return;
  sink.capture(name, viewerRole && name !== "signed_in" ? { ...properties, role: viewerRole } : { ...properties });
}

/** The status of a refused request, or undefined when no answer came (no network) or it was not a refusal. */
export function refusalStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  const { status } = error as { status: unknown };
  return httpStatus(status) ? (status as number) : undefined;
}

/**
 * The only way to send an event. Each one is called after the action succeeded, or with the status of a refusal. Nothing here
 * takes a string from the page: roles, reasons, lists and themes are fixed words, and the rest is a number.
 */
export const track = {
  /** The page view. `$pageview` carries no property; the path is rebuilt from the address by `sanitizeEvent`. */
  pageView: () => send("$pageview", {}),
  signedIn: (role: Role) => {
    viewerRole = role;
    send("signed_in", { role });
  },
  shiftClaimed: () => send("shift_claimed", {}),
  claimRefused: (status: number) => send("claim_refused", { status }),
  /** `role` is the actor's (the viewer's), added to every event. */
  shiftCancelled: (reason: CancelReason) => send("shift_cancelled", { reason }),
  shiftsBulkCancelled: (count: number) => send("shifts_bulk_cancelled", { count }),
  shiftPosted: () => send("shift_posted", {}),
  credentialUploaded: () => send("credential_uploaded", {}),
  credentialReviewed: (result: ReviewResult) => send("credential_reviewed", { result }),
  exportDownloaded: (list: ExportedList) => send("export_downloaded", { list }),
  quickJumpOpened: () => send("quick_jump_opened", {}),
  themeChanged: (theme: ThemeValue) => send("theme_changed", { theme }),
};

// ---------- The page, as a path ----------

/** The role pages. Anything else that is not a record page is reported as `/other`, so a typed-in address is never sent. */
const PLAIN_PATHS: readonly string[] = ["/", "/nurse", "/agency", "/admin"];
const RECORD_PAGES: Readonly<Record<string, string>> = { shifts: "/shifts/:id", nurses: "/nurses/:id", agencies: "/agencies/:id" };

/**
 * The page as a path with no query string, no fragment and no record id: `/shifts/shift-4` becomes `/shifts/:id`. A path that is
 * not one of ours is `/other`. Whatever comes in (a full address, a path with a query), only this comes out.
 */
export function safePath(input: unknown): string {
  if (typeof input !== "string") return "/other";
  let path = input;
  // A full address: keep what follows the host.
  const afterHost = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*(.*)$/i.exec(path);
  if (afterHost) path = afterHost[1] === "" ? "/" : afterHost[1];
  path = path.split(/[?#]/)[0];
  if (path.length > 1) path = path.replace(/\/+$/, "");
  if (PLAIN_PATHS.includes(path)) return path;
  const [, first, second, ...rest] = path.split("/");
  const record = first ? RECORD_PAGES[first] : undefined;
  return record && second && rest.length === 0 ? record : "/other";
}

// ---------- What PostHog may send ----------

/** What PostHog hands to `before_send`. Only the parts we read are named. */
export type OutgoingEvent = { event: string; properties: Record<string, unknown> };

/**
 * PostHog's own bookkeeping the server needs to count visitors and sessions: random ids made in the browser, and the library name.
 * Nothing here comes from the page or the person. The rest of the properties PostHog adds (`$current_url`, `$referrer`,
 * `$referring_domain`, `$initial_*`, the title, the screen size, the time zone, the language) are not kept.
 */
const TECHNICAL: readonly string[] = [
  "token",
  "distinct_id",
  "$device_id",
  "$session_id",
  "$window_id",
  "$lib",
  "$lib_version",
  "$is_identified",
  "$process_person_profile",
  "$browser",
  "$os",
  "$device_type",
];

/**
 * The last gate before anything leaves the browser (`before_send`). An event that is not ours is dropped (`$autocapture`,
 * `$identify`, `$pageleave`, `$exception`, `$web_vitals`, `$set` and the rest never go). For ours, the properties are built
 * again from the allowlist, each value is checked, `$pathname` is rebuilt by `safePath`, and `$set`, `$set_once` and
 * `$unset` are removed, so no person property can travel. The role is the only person-ish value, and only one of three words.
 */
export function sanitizeEvent<T extends OutgoingEvent>(result: T | null): T | null {
  if (!result || !Object.hasOwn(SCHEMA, result.event)) return null;
  const allowed: Record<string, Validator> = SCHEMA[result.event as EventName];
  const incoming = result.properties ?? {};
  const properties: Record<string, unknown> = {};

  for (const key of TECHNICAL) {
    const value = incoming[key];
    if (typeof value === "string" || typeof value === "boolean") properties[key] = value;
  }
  for (const [key, check] of Object.entries(allowed)) {
    if (check(incoming[key])) properties[key] = incoming[key];
  }
  if (oneOf(ROLES)(incoming.role)) properties.role = incoming.role;
  if (result.event === "$pageview") properties.$pathname = safePath(incoming.$pathname);

  const clean: Record<string, unknown> = { ...result, properties };
  delete clean.$set;
  delete clean.$set_once;
  delete clean.$unset;
  return clean as T;
}

// ---------- Starting PostHog ----------

/** Where the browser sends events: our own address, which the server forwards to PostHog (`next.config.ts`). */
export const INGEST_PATH = "/ingest";

/**
 * The PostHog settings. Everything that reads the page or the person is off. The server-side project settings (IP discard,
 * no recording) are a second lock behind these. `persistence: "memory"` keeps no cookie and no local storage, so there is
 * nothing to ask consent for: a reload is a new anonymous visitor.
 */
export const POSTHOG_CONFIG = {
  api_host: INGEST_PATH,
  ui_host: "https://us.posthog.com",
  person_profiles: "identified_only",
  persistence: "memory",
  respect_dnt: true,
  autocapture: false,
  rageclick: false,
  capture_pageview: false,
  capture_pageleave: false,
  capture_dead_clicks: false,
  capture_heatmaps: false,
  capture_exceptions: false,
  capture_performance: false,
  disable_session_recording: true,
  disable_surveys: true,
  disable_product_tours: true,
  disable_conversations: true,
  disable_web_experiments: true,
  advanced_disable_flags: true,
  advanced_disable_feature_flags: true,
  advanced_disable_toolbar_metrics: true,
  disable_external_dependency_loading: true,
  save_referrer: false,
  before_send: sanitizeEvent,
} as const;

/** The part of the `posthog-js` module the app uses. Kept small so a test can stand in for it. */
export type PostHogLike = {
  init: (key: string, config: Record<string, unknown>) => unknown;
  capture: (name: string, properties?: Record<string, unknown>) => unknown;
  reset: () => void;
};

/**
 * Loads PostHog and turns the sink on, but only when there is a key. With no key the loader is never called, so the library
 * is not even downloaded: tests, e2e, local runs and previews without the key send nothing. Returns whether it started.
 */
export async function startAnalytics(key: string | undefined, load: () => Promise<PostHogLike>): Promise<boolean> {
  if (!key) return false;
  try {
    const posthog = await load();
    posthog.init(key, { ...POSTHOG_CONFIG });
    setSink({ capture: (name, properties) => void posthog.capture(name, properties), reset: () => posthog.reset() });
    return true;
  } catch {
    // Analytics must never break the app. The sink stays off.
    return false;
  }
}
