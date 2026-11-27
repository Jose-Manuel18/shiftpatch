// Product analytics (PostHog) in the browser, privacy-safe by construction. No React and no PostHog import in this file, so the
// rules are tested alone. Four layers, each one enough to keep personal data out:
//   1. `track` is the only way to send an event. Every event has a fixed name and fixed, typed properties, so a call site
//      cannot pass a name, an email, an id or a search text by mistake.
//   2. `sanitizeEvent` runs on everything PostHog is about to send (its `before_send`). It drops any event we do not own,
//      rebuilds the properties from an allowlist, checks each value again and reduces the page to a path with placeholders.
//      The only identity it lets through is a pseudonym the server made (32 hex characters), never an id, a name or an email.
//   3. The PostHog settings in `POSTHOG_CONFIG` switch off everything that reads the page: no recording, no autocapture,
//      no heatmaps, no surveys.
//   4. `planAnalytics` decides whether anything runs at all: a browser privacy signal (GPC, DNT) or the person's own
//      "Don't measure my use" switch means nothing is loaded, sent or stored.
// The business events (claim, cancel, post, upload, review, sign-in) are sent from the server, once, after the change was
// saved (`src/lib/analytics/server.ts`). The browser sends page views and three UI events only, so nothing counts twice.
// Nothing is loaded or sent unless `NEXT_PUBLIC_POSTHOG_KEY` is set (`startAnalytics`). README, "Analytics", lists it all.

import {
  isPseudonym,
  isRole,
  isVisitorId,
  LISTS,
  oneOf,
  THEMES,
  type Validator,
} from "../analytics/schema";
import type { Role } from "./session";

// ---------- The events ----------

export type ThemeValue = "system" | "light" | "dark";
export type ExportedList = "timesheets" | "audit_log";

/**
 * Every event the browser sends and the properties it may carry, with the check each value must pass. `role` is added to all of
 * them when someone is signed in. The page view is `$pageview`, the one PostHog name we keep, and carries no property of its own
 * (its path is rebuilt from the address by `safePath`). `$identify` and `$groupidentify` are handled apart in `sanitizeEvent`.
 */
const SCHEMA = {
  $pageview: {},
  export_downloaded: { list: oneOf(LISTS) },
  quick_jump_opened: {},
  theme_changed: { theme: oneOf(THEMES) },
} as const satisfies Record<string, Record<string, Validator>>;

export type EventName = keyof typeof SCHEMA;

/** What each event carries, spelled out so a call site gets a type error for anything else. */
type EventProps = {
  $pageview: Record<never, never>;
  export_downloaded: { list: ExportedList };
  quick_jump_opened: Record<never, never>;
  theme_changed: { theme: ThemeValue };
};

// ---------- The sink: what actually sends ----------

export type Sink = {
  capture: (name: string, properties: Record<string, unknown>) => void;
  /** Names the visitor by a pseudonym. `role` is the only person property. */
  identify: (id: string, properties: { role: string }) => void;
  /** Puts the visitor in the `agency` group, by the agency's pseudonym. */
  group: (type: "agency", key: string) => void;
  /** A fresh anonymous visitor. */
  reset: () => void;
  /** Stops capturing and removes what PostHog stored in this browser (its cookie and local storage). */
  pause: () => void;
  resume: () => void;
};

let sink: Sink | undefined;
let viewerRole: Role | undefined;
let paused = false;
/** Held while the person's choice is not known yet (just after sign-in): nothing is sent, and PostHog is left as it is. */
let held = false;
/** The pseudonym PostHog currently knows this visitor by, if any. */
let identifiedAs: string | undefined;

/** Called once PostHog is ready. Until then, and always when no key is set, every `track` call does nothing. */
export function setSink(next: Sink | undefined): void {
  sink = next;
  paused = false;
  held = false;
  identifiedAs = undefined;
}

/** The role of whoever is signed in, attached to every later event. `undefined` when nobody is. */
export function setViewerRole(role: Role | undefined): void {
  viewerRole = role;
}

/** The signed-out moment (and a change of person): a fresh anonymous visitor, no role. */
export function resetAnalytics(): void {
  viewerRole = undefined;
  identifiedAs = undefined;
  sink?.reset();
}

/** From now on nothing is captured, and PostHog's stored visitor id is removed. Safe to call twice. */
export function pauseAnalytics(): void {
  if (paused) return;
  paused = true;
  identifiedAs = undefined;
  sink?.reset();
  sink?.pause();
}

/** Nothing is sent while held. Unlike `pauseAnalytics` it touches nothing PostHog stored: it lasts the moment between sign-in and the answer. */
export function holdAnalytics(hold: boolean): void {
  held = hold;
}

export function resumeAnalytics(): void {
  if (!paused) return;
  paused = false;
  sink?.resume();
}

/**
 * Names the visitor by `id` (a pseudonym the server made) and, for an agency user, puts them in the `agency` group. Does it once
 * per person: a second call with the same id does nothing, and a different id starts a fresh visitor first, so two people on one
 * browser are never joined. With no id (nobody signed in) a visitor who was named becomes anonymous again.
 */
export function applyIdentity(identity: { id: string; role: Role; agencyGroup?: string } | undefined): void {
  if (!sink || paused) return;
  if (!identity) {
    if (identifiedAs) resetAnalytics();
    return;
  }
  if (!isPseudonym(identity.id) || !isRole(identity.role)) return;
  if (identifiedAs === identity.id) return;
  if (identifiedAs) sink.reset();
  identifiedAs = identity.id;
  sink.identify(identity.id, { role: identity.role });
  if (identity.agencyGroup && isPseudonym(identity.agencyGroup)) sink.group("agency", identity.agencyGroup);
}

function send<N extends EventName>(name: N, properties: EventProps[N]): void {
  if (!sink || paused || held) return;
  sink.capture(name, viewerRole ? { ...properties, role: viewerRole } : { ...properties });
}

/**
 * The only way to send an event from the browser. Nothing here takes a string from the page: lists and themes are fixed words.
 * The business events are not here on purpose: the server sends them (`src/lib/analytics/server.ts`).
 */
export const track = {
  /** The page view. `$pageview` carries no property; the path is rebuilt from the address by `sanitizeEvent`. */
  pageView: () => send("$pageview", {}),
  exportDownloaded: (list: ExportedList) => send("export_downloaded", { list }),
  quickJumpOpened: () => send("quick_jump_opened", {}),
  themeChanged: (theme: ThemeValue) => send("theme_changed", { theme }),
};

// ---------- Who may be measured ----------

/** What `GET /api/me/analytics` says. Both ids are pseudonyms or null. */
export type Preference = { optOut: boolean; analyticsId: string | null; agencyGroup: string | null };

/** The answer of `GET` or `PUT /api/me/analytics`, or undefined when it is not that shape. A pseudonym that is not 32 hex characters is refused. */
export function parsePreference(value: unknown): Preference | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { optOut, analyticsId, agencyGroup } = value as Record<string, unknown>;
  if (typeof optOut !== "boolean") return undefined;
  if (analyticsId !== null && !isPseudonym(analyticsId)) return undefined;
  if (agencyGroup !== null && !isPseudonym(agencyGroup)) return undefined;
  return { optOut, analyticsId: analyticsId as string | null, agencyGroup: agencyGroup as string | null };
}

type PrivacyNavigator = { globalPrivacyControl?: boolean; doNotTrack?: string | null; msDoNotTrack?: string | null };

const isDntOn = (value: unknown) => value === "1" || value === "yes";

/**
 * A browser privacy signal: Global Privacy Control, or Do Not Track from the navigator or the window. Either one means nothing is
 * loaded or sent, whatever the person's own switch says.
 */
export function browserPrivacySignal(navigator: PrivacyNavigator | undefined, window?: object): boolean {
  return navigator?.globalPrivacyControl === true || isDntOn(navigator?.doNotTrack) || isDntOn(navigator?.msDoNotTrack) || isDntOn((window as { doNotTrack?: unknown } | undefined)?.doNotTrack);
}

/** Where the person's preference stands: asked for (`pending`), unanswered (`failed`), or the server's answer. */
export type PreferenceState = "pending" | "failed" | Preference;

export type Plan =
  | { kind: "wait" }
  | { kind: "off" }
  | { kind: "on"; identity?: { id: string; role: Role; agencyGroup?: string } };

/**
 * Whether analytics runs, from what is known now. A browser privacy signal always wins. Signed out, it is anonymous page views
 * (or nothing when consent is required, since nobody has said yes). Signed in, nothing runs until the server has said what the person
 * chose, and nothing runs if it could not say or they opted out. With a pseudonym the visitor is named by it; without one, they stay anonymous.
 */
export function planAnalytics(input: {
  signal: boolean;
  requireConsent: boolean;
  status: "loading" | "signed-in" | "signed-out" | "unreachable";
  role?: Role;
  preference: PreferenceState;
}): Plan {
  if (input.signal) return { kind: "off" };
  switch (input.status) {
    case "loading":
      return { kind: "wait" };
    case "unreachable":
      return { kind: "off" };
    case "signed-out":
      return input.requireConsent ? { kind: "off" } : { kind: "on" };
    case "signed-in": {
      const { preference, role } = input;
      if (preference === "pending") return { kind: "wait" };
      if (preference === "failed" || preference.optOut || !role) return { kind: "off" };
      const identity = preference.analyticsId ? { id: preference.analyticsId, role, ...(preference.agencyGroup ? { agencyGroup: preference.agencyGroup } : {}) } : undefined;
      return identity ? { kind: "on", identity } : { kind: "on" };
    }
  }
}

// ---------- The page, as a path ----------

/** The role pages. Anything else that is not a record page is reported as `/other`, so a typed-in address is never sent. */
const PLAIN_PATHS: readonly string[] = ["/", "/nurse", "/agency", "/admin", "/privacy"];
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
 * `distinct_id` is checked apart: it must be a random visitor id or one of our pseudonyms.
 */
const TECHNICAL: readonly string[] = [
  "token",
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

/** The one person property that may leave: `{ role }`, and only when the role is one of the three words. */
const personSet = (value: unknown): { role: string } | undefined => {
  const role = typeof value === "object" && value !== null ? (value as Record<string, unknown>).role : undefined;
  return typeof role === "string" && isRole(role) ? { role } : undefined;
};

/** `$groups` keeps only the `agency` group, and only when its key is a pseudonym. */
const groupsOf = (value: unknown): { agency: string } | undefined => {
  const agency = typeof value === "object" && value !== null ? (value as Record<string, unknown>).agency : undefined;
  return isPseudonym(agency) ? { agency: agency as string } : undefined;
};

/**
 * The last gate before anything leaves the browser (`before_send`). An event that is not ours is dropped (`$autocapture`,
 * `$pageleave`, `$exception`, `$web_vitals`, `$create_alias` and the rest never go). `$identify` goes only when it names a
 * pseudonym, and `$groupidentify` only for the `agency` group by a pseudonym. For all of ours, the properties are built again from
 * the allowlist, each value is checked, `$pathname` is rebuilt by `safePath`, and the only person property left is `$set: { role }`
 * (nothing else in `$set`, nothing in `$set_once` or `$unset`). An event whose `distinct_id`, when it has one, is neither a visitor id nor a pseudonym is dropped.
 */
export function sanitizeEvent<T extends OutgoingEvent>(result: T | null): T | null {
  if (!result) return null;
  const incoming = result.properties ?? {};
  // PostHog adds `distinct_id` to most events only after `before_send`, so it may be missing here. When it is there, it must be right.
  if (incoming.distinct_id !== undefined && !isVisitorId(incoming.distinct_id)) return null;

  const isIdentify = result.event === "$identify";
  const isGroupIdentify = result.event === "$groupidentify";
  if (isIdentify && !isPseudonym(incoming.distinct_id)) return null;
  if (isGroupIdentify && !(incoming.$group_type === "agency" && isPseudonym(incoming.$group_key))) return null;
  if (!isIdentify && !isGroupIdentify && !Object.hasOwn(SCHEMA, result.event)) return null;

  const properties: Record<string, unknown> = incoming.distinct_id === undefined ? {} : { distinct_id: incoming.distinct_id };
  for (const key of TECHNICAL) {
    const value = incoming[key];
    if (typeof value === "string" || typeof value === "boolean") properties[key] = value;
  }
  const groups = groupsOf(incoming.$groups);
  if (groups) properties.$groups = groups;
  // No location lookup. Events reach PostHog from our server (`/ingest` forwards no visitor address), so PostHog would place every
  // visitor at the server's data centre and write that onto their person. The server's own events send the same flag (`disableGeoip`).
  properties.$geoip_disable = true;

  if (isIdentify) {
    if (isVisitorId(incoming.$anon_distinct_id)) properties.$anon_distinct_id = incoming.$anon_distinct_id;
    const set = personSet(incoming.$set);
    if (set) properties.$set = set;
  } else if (isGroupIdentify) {
    properties.$group_type = "agency";
    properties.$group_key = incoming.$group_key;
  } else {
    const allowed: Record<string, Validator> = SCHEMA[result.event as EventName];
    for (const [key, check] of Object.entries(allowed)) {
      if (check(incoming[key])) properties[key] = incoming[key];
    }
    if (isRole(incoming.role)) properties.role = incoming.role;
    if (result.event === "$pageview") properties.$pathname = safePath(incoming.$pathname);
  }

  const clean: Record<string, unknown> = { ...result, properties };
  delete clean.$set_once;
  delete clean.$unset;
  const set = isIdentify ? personSet((result as Record<string, unknown>).$set) : undefined;
  if (set) clean.$set = set;
  else delete clean.$set;
  return clean as T;
}

// ---------- Starting PostHog ----------

/** Where the browser sends events: our own address, which the server forwards to PostHog (`src/app/ingest`). */
export const INGEST_PATH = "/ingest";

/**
 * The PostHog settings. Everything that reads the page is off. The server-side project settings (IP discard, no recording) are a
 * second lock behind these. The visitor id is kept in this browser (a cookie and local storage, `persistence`), so a person's
 * visits join up once they are named by their pseudonym; `/privacy` says so, and the "Don't measure my use" switch removes it.
 * The cookie is for this host only (`cross_subdomain_cookie`).
 */
export const POSTHOG_CONFIG = {
  api_host: INGEST_PATH,
  ui_host: "https://us.posthog.com",
  person_profiles: "identified_only",
  persistence: "localStorage+cookie",
  cross_subdomain_cookie: false,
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

type StoredVisitor = {
  storage: { length: number; key: (index: number) => string | null; removeItem: (key: string) => void };
  document: { cookie: string };
};

/**
 * Removes what PostHog keeps in this browser: the visitor id in local storage (`ph_<key>_posthog`) and in its cookie of the same name. PostHog's
 * own opt-out stops capturing but was seen to leave both in place (e2e), so it is not relied on. Its small opt-out flag (`__ph_opt_in_out_...`) holds no
 * id and stays, so a later start knows the person opted out.
 */
export function clearStoredVisitor({ storage, document }: StoredVisitor): void {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith("ph_")) keys.push(key);
  }
  for (const key of keys) storage.removeItem(key);
  for (const part of document.cookie.split(";")) {
    const name = part.trim().split("=")[0];
    if (name.startsWith("ph_")) document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`;
  }
}

/** The part of the `posthog-js` module the app uses. Kept small so a test can stand in for it. */
export type PostHogLike = {
  init: (key: string, config: Record<string, unknown>) => unknown;
  capture: (name: string, properties?: Record<string, unknown>) => unknown;
  identify: (id: string, properties?: Record<string, unknown>) => unknown;
  group: (type: string, key: string) => unknown;
  reset: () => void;
  opt_out_capturing: () => void;
  opt_in_capturing: (options?: Record<string, unknown>) => void;
  has_opted_out_capturing: () => boolean;
};

/**
 * Loads PostHog and turns the sink on, but only when there is a key. With no key the loader is never called, so the library
 * is not even downloaded: tests, e2e, local runs and previews without the key send nothing. Returns whether it started.
 */
export async function startAnalytics(key: string | undefined, load: () => Promise<PostHogLike>): Promise<boolean> {
  if (!key) return false;
  try {
    const posthog = await load();
    // A Secure cookie is refused over plain http (a local run), so it is asked for only on https.
    const secure = globalThis.location?.protocol === "https:";
    posthog.init(key, { ...POSTHOG_CONFIG, secure_cookie: secure });
    setSink({
      capture: (name, properties) => void posthog.capture(name, properties),
      identify: (id, properties) => void posthog.identify(id, properties),
      group: (type, groupKey) => void posthog.group(type, groupKey),
      reset: () => posthog.reset(),
      pause: () => {
        posthog.opt_out_capturing();
        try {
          clearStoredVisitor({ storage: globalThis.localStorage, document: globalThis.document });
        } catch {
          // Storage blocked: there is nothing stored to remove.
        }
      },
      // `opt_in_capturing` sends an event of its own by default. Ours sends none.
      resume: () => {
        if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing({ captureEventName: false });
      },
    });
    // A visitor who opted out earlier in this browser starts opted out: the first thing a permitted start does is undo it.
    if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing({ captureEventName: false });
    return true;
  } catch {
    // Analytics must never break the app. The sink stays off.
    return false;
  }
}
