import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyIdentity,
  clearStoredVisitor,
  browserPrivacySignal,
  holdAnalytics,
  parsePreference,
  pauseAnalytics,
  planAnalytics,
  POSTHOG_CONFIG,
  resetAnalytics,
  resumeAnalytics,
  safePath,
  sanitizeEvent,
  setSink,
  setViewerRole,
  startAnalytics,
  track,
  type PostHogLike,
  type Sink,
} from "@/lib/client/analytics";

afterEach(() => {
  setSink(undefined);
  setViewerRole(undefined);
});

const ANON = "019a5e2c-1c6a-7d3a-a5a7-aaaaaaaaaaaa";
const PSEUDONYM = "3f2a9c0d8e7b6a5f4d3c2b1a09f8e7d6";
const AGENCY_GROUP = "a1b2c3d4e5f60718293a4b5c6d7e8f90";

/** What PostHog would hand to `before_send` for a page view: its own defaults, full of the page and the person. */
const rawPageView = () => ({
  uuid: "u1",
  event: "$pageview",
  timestamp: new Date(),
  properties: {
    token: "phc_test",
    distinct_id: ANON,
    $device_id: "0190-device",
    $session_id: "0190-session",
    $window_id: "0190-window",
    $lib: "web",
    $lib_version: "1.455.4",
    $is_identified: false,
    $process_person_profile: false,
    $browser: "Chrome",
    $os: "Mac OS X",
    $device_type: "Desktop",
    $current_url: "https://app.example/shifts/shift-4?q=Maria%20Lopez",
    $pathname: "/shifts/shift-4",
    $host: "app.example",
    $referrer: "https://mail.example/inbox/abc",
    $referring_domain: "mail.example",
    $initial_referrer: "https://mail.example/inbox/abc",
    $initial_current_url: "https://app.example/?email=maria@example.com",
    $title: "Maria Lopez - ShiftPatch",
    $timezone: "America/Chicago",
    $screen_height: 900,
    email: "maria@example.com",
    name: "Maria Lopez",
    fileName: "license-maria.pdf",
  },
  $set: { email: "maria@example.com" },
  $set_once: { $initial_referrer: "https://mail.example/inbox/abc" },
});

const identifyEvent = (overrides: Record<string, unknown> = {}, set: unknown = { role: "nurse", email: "maria@example.com", name: "Maria Lopez" }) => ({
  event: "$identify",
  properties: {
    token: "phc_test",
    distinct_id: PSEUDONYM,
    $anon_distinct_id: ANON,
    $device_id: "0190-device",
    $set: set,
    $set_once: { $initial_referrer: "https://mail.example/x" },
    $current_url: "https://app.example/nurse?q=Maria",
    email: "maria@example.com",
    ...overrides,
  },
  $set: set,
  $set_once: { $initial_referrer: "https://mail.example/x" },
});

describe("sanitizeEvent: the last gate before anything leaves the browser", () => {
  it("keeps a page view as a path with a placeholder, and nothing that names the page or the person", () => {
    const clean = sanitizeEvent(rawPageView());
    expect(clean?.event).toBe("$pageview");
    expect(clean?.properties.$pathname).toBe("/shifts/:id");
    expect(Object.keys(clean?.properties ?? {}).sort()).toEqual(
      ["$browser", "$device_id", "$device_type", "$geoip_disable", "$is_identified", "$lib", "$lib_version", "$os", "$pathname", "$process_person_profile", "$session_id", "$window_id", "distinct_id", "token"].sort(),
    );
  });

  it("strips $current_url, the referrers, the title and every custom field, whatever they hold", () => {
    const text = JSON.stringify(sanitizeEvent(rawPageView()));
    for (const leak of ["Maria", "maria@", "shift-4", "Lopez", "license", "mail.example", "q=", "email", "app.example", "America/Chicago"]) {
      expect(text).not.toContain(leak);
    }
  });

  it("removes person properties from every event that is not an identify ($set, $set_once, $unset)", () => {
    const clean = sanitizeEvent({ ...rawPageView(), $unset: ["email"] }) as Record<string, unknown>;
    expect(clean.$set).toBeUndefined();
    expect(clean.$set_once).toBeUndefined();
    expect(clean.$unset).toBeUndefined();
  });

  it("drops every event that is not ours: autocapture, page leave, errors, vitals, heatmaps, dead clicks, flags, aliases", () => {
    for (const event of ["$autocapture", "$pageleave", "$exception", "$web_vitals", "$$heatmap", "$dead_click", "$rageclick", "$set", "$create_alias", "$feature_flag_called", "$opt_in", "$snapshot", "made_up"]) {
      expect(sanitizeEvent({ event, properties: { distinct_id: ANON, $current_url: "https://app.example/?q=x" } })).toBeNull();
    }
    expect(sanitizeEvent(null)).toBeNull();
  });

  it("drops the business events: the server sends those, so a browser copy would count twice", () => {
    for (const event of ["signed_in", "shift_claimed", "claim_refused", "shift_cancelled", "shifts_bulk_cancelled", "shift_posted", "shift_deleted", "credential_uploaded", "credential_reviewed"]) {
      expect(sanitizeEvent({ event, properties: { distinct_id: ANON, role: "nurse" } }), event).toBeNull();
    }
  });

  it("turns PostHog's location lookup off on every event, whatever the browser sent", () => {
    // Events reach PostHog from our server, so a lookup would place every visitor at the server's data centre.
    for (const raw of [rawPageView(), { event: "theme_changed", properties: { distinct_id: ANON, theme: "dark", $geoip_disable: false } }]) {
      expect((sanitizeEvent(raw)?.properties as Record<string, unknown> | undefined)?.$geoip_disable).toBe(true);
    }
  });

  it("drops an inherited name such as constructor or toString", () => {
    expect(sanitizeEvent({ event: "constructor", properties: { distinct_id: ANON } })).toBeNull();
    expect(sanitizeEvent({ event: "toString", properties: { distinct_id: ANON } })).toBeNull();
  });

  it("keeps the properties of our events only when the value is one of the allowed words", () => {
    const keep = (event: string, properties: Record<string, unknown>) => {
      const { distinct_id, $geoip_disable, ...rest } = (sanitizeEvent({ event, properties: { distinct_id: ANON, ...properties } })?.properties ?? {}) as Record<string, unknown>;
      expect(distinct_id).toBe(ANON);
      expect($geoip_disable).toBe(true);
      return rest;
    };
    expect(keep("export_downloaded", { list: "audit_log", role: "admin" })).toEqual({ list: "audit_log", role: "admin" });
    expect(keep("theme_changed", { theme: "dark" })).toEqual({ theme: "dark" });
    expect(keep("quick_jump_opened", {})).toEqual({});

    // Free text, ids, names and the wrong type never pass, even under a key we use.
    expect(keep("theme_changed", { theme: "Maria Lopez" })).toEqual({});
    expect(keep("theme_changed", { theme: "dark", email: "maria@example.com", name: "Maria", nurseId: "nurse-1" })).toEqual({ theme: "dark" });
    expect(keep("export_downloaded", { list: "timesheets?q=Maria" })).toEqual({});
    expect(keep("export_downloaded", { list: "timesheets", role: "Maria Lopez" })).toEqual({ list: "timesheets" });
    expect(keep("quick_jump_opened", { shiftId: "shift-4", fileName: "tb-result.pdf", role: "RN" })).toEqual({});
  });

  it("drops an event whose distinct_id is a real id, a name or an email (only a visitor id or a pseudonym may name anyone)", () => {
    for (const distinct_id of ["nurse-1", "Maria Lopez", "maria@example.com", "", 42, null, "3f2a9c0d8e7b6a5f4d3c2b1a09f8e7dZ"]) {
      expect(sanitizeEvent({ event: "$pageview", properties: { distinct_id } }), String(distinct_id)).toBeNull();
    }
    // PostHog adds its own id after this gate, so an event with none is fine. An identify with none is not (it must name a pseudonym).
    expect(sanitizeEvent({ event: "$pageview", properties: {} })).not.toBeNull();
    expect(sanitizeEvent({ event: "$identify", properties: {} })).toBeNull();
    expect(sanitizeEvent({ event: "$pageview", properties: { distinct_id: PSEUDONYM } })).not.toBeNull();
  });
});

describe("sanitizeEvent: identify and groups, with only the allowed fields", () => {
  it("lets $identify through when it names a pseudonym, with `role` as the only person property", () => {
    const clean = sanitizeEvent(identifyEvent()) as unknown as Record<string, unknown> & { properties: Record<string, unknown> };
    expect(clean.event).toBe("$identify");
    expect(clean.properties).toEqual({ token: "phc_test", distinct_id: PSEUDONYM, $anon_distinct_id: ANON, $device_id: "0190-device", $geoip_disable: true, $set: { role: "nurse" } });
    expect(clean.$set).toEqual({ role: "nurse" });
    expect(clean.$set_once).toBeUndefined();
    const text = JSON.stringify(clean);
    for (const leak of ["Maria", "maria@", "app.example", "mail.example", "q="]) expect(text).not.toContain(leak);
  });

  it("drops $identify when it names anything but a pseudonym: an id, an email, a name, a visitor id", () => {
    for (const distinct_id of ["nurse-1", "maria@example.com", "Maria Lopez", ANON]) {
      expect(sanitizeEvent(identifyEvent({ distinct_id })), distinct_id).toBeNull();
    }
  });

  it("keeps no $set at all when the role is not one of the three words", () => {
    const clean = sanitizeEvent(identifyEvent({}, { role: "Maria Lopez", email: "maria@example.com" })) as unknown as Record<string, unknown> & { properties: Record<string, unknown> };
    expect(clean.$set).toBeUndefined();
    expect(clean.properties.$set).toBeUndefined();
  });

  it("drops a $anon_distinct_id that is not a random visitor id", () => {
    const clean = sanitizeEvent(identifyEvent({ $anon_distinct_id: "maria@example.com" }));
    expect(clean?.properties.$anon_distinct_id).toBeUndefined();
  });

  it("lets $groupidentify through only for the agency group, by a pseudonym, and drops any group property", () => {
    const group = (properties: Record<string, unknown>) =>
      sanitizeEvent({ event: "$groupidentify", properties: { distinct_id: PSEUDONYM, token: "phc_test", ...properties } });
    const clean = group({ $group_type: "agency", $group_key: AGENCY_GROUP, $group_set: { name: "Sunrise Health Staffing" }, email: "a@b.c" });
    expect(clean?.properties).toEqual({ token: "phc_test", distinct_id: PSEUDONYM, $group_type: "agency", $group_key: AGENCY_GROUP, $geoip_disable: true });
    expect(group({ $group_type: "agency", $group_key: "agency-a" })).toBeNull();
    expect(group({ $group_type: "Sunrise Health Staffing", $group_key: AGENCY_GROUP })).toBeNull();
    expect(group({ $group_type: "company", $group_key: AGENCY_GROUP })).toBeNull();
  });

  it("keeps `$groups` on an event only as { agency: pseudonym }", () => {
    const withGroups = (groups: unknown) => sanitizeEvent({ event: "$pageview", properties: { distinct_id: PSEUDONYM, $groups: groups } })?.properties.$groups;
    expect(withGroups({ agency: AGENCY_GROUP })).toEqual({ agency: AGENCY_GROUP });
    expect(withGroups({ agency: AGENCY_GROUP, company: "Sunrise" })).toEqual({ agency: AGENCY_GROUP });
    expect(withGroups({ agency: "agency-a" })).toBeUndefined();
    expect(withGroups({ agency: "Sunrise Health Staffing" })).toBeUndefined();
    expect(withGroups("agency-a")).toBeUndefined();
  });
});

describe("safePath", () => {
  it("is the path only: no query string, no fragment, no trailing slash", () => {
    expect(safePath("/nurse?q=Maria%20Lopez&page=2")).toBe("/nurse");
    expect(safePath("/admin#credentials")).toBe("/admin");
    expect(safePath("/agency/")).toBe("/agency");
    expect(safePath("/?email=maria@example.com")).toBe("/");
    expect(safePath("https://app.example/admin?q=x#y")).toBe("/admin");
    expect(safePath("https://app.example")).toBe("/");
    expect(safePath("/privacy?from=login")).toBe("/privacy");
  });

  it("replaces every record id with a placeholder", () => {
    expect(safePath("/shifts/shift-4")).toBe("/shifts/:id");
    expect(safePath("/nurses/nurse-1")).toBe("/nurses/:id");
    expect(safePath("/agencies/agency-a")).toBe("/agencies/:id");
    expect(safePath("/shifts/0190c5e2-1c6a-7d3a-a5a7-aaaaaaaaaaaa?from=2026-10-01")).toBe("/shifts/:id");
    expect(safePath("/nurses/maria%20lopez")).toBe("/nurses/:id");
  });

  it("calls anything else /other, so a typed-in address is never sent", () => {
    expect(safePath("/nurses")).toBe("/other");
    expect(safePath("/shifts/shift-4/extra")).toBe("/other");
    expect(safePath("/maria@example.com")).toBe("/other");
    expect(safePath("/admin/secret")).toBe("/other");
    expect(safePath(undefined)).toBe("/other");
    expect(safePath(42)).toBe("/other");
  });
});

describe("track: the only way to send an event", () => {
  type Spy = Sink & { calls: [string, Record<string, unknown>][]; resets: number; identified: [string, unknown][]; groups: [string, string][]; paused: number; resumed: number };
  const sink = (): Spy => {
    const self: Spy = {
      calls: [],
      resets: 0,
      identified: [],
      groups: [],
      paused: 0,
      resumed: 0,
      capture: (name, properties) => void self.calls.push([name, properties]),
      identify: (id, properties) => void self.identified.push([id, properties]),
      group: (type, key) => void self.groups.push([type, key]),
      reset: () => void self.resets++,
      pause: () => void self.paused++,
      resume: () => void self.resumed++,
    };
    return self;
  };

  it("does nothing while there is no sink (no key)", () => {
    expect(() => track.pageView()).not.toThrow();
    expect(() => resetAnalytics()).not.toThrow();
    expect(() => applyIdentity({ id: PSEUDONYM, role: "nurse" })).not.toThrow();
    expect(() => pauseAnalytics()).not.toThrow();
  });

  it("has only the browser's own events: no business event can be sent from here (nothing counts twice)", () => {
    expect(Object.keys(track).sort()).toEqual(["exportDownloaded", "pageView", "quickJumpOpened", "themeChanged"]);
  });

  it("sends each event with its fixed properties and the viewer's role", () => {
    const s = sink();
    setSink(s);
    setViewerRole("agency");
    track.exportDownloaded("timesheets");
    track.quickJumpOpened();
    track.themeChanged("system");
    track.pageView();
    expect(s.calls).toEqual([
      ["export_downloaded", { list: "timesheets", role: "agency" }],
      ["quick_jump_opened", { role: "agency" }],
      ["theme_changed", { theme: "system", role: "agency" }],
      ["$pageview", { role: "agency" }],
    ]);
  });

  it("sends no role while nobody is signed in, and reset forgets it", () => {
    const s = sink();
    setSink(s);
    track.themeChanged("dark");
    setViewerRole("nurse");
    track.quickJumpOpened();
    resetAnalytics();
    track.themeChanged("light");
    expect(s.calls).toEqual([["theme_changed", { theme: "dark" }], ["quick_jump_opened", { role: "nurse" }], ["theme_changed", { theme: "light" }]]);
    expect(s.resets).toBe(1);
  });

  it("only ever sends events the sanitizer lets through, with every property intact", () => {
    const s = sink();
    setSink(s);
    setViewerRole("admin");
    track.exportDownloaded("audit_log");
    track.themeChanged("light");
    track.quickJumpOpened();
    track.pageView();
    for (const [event, properties] of s.calls) {
      const clean = sanitizeEvent({ event, properties: { distinct_id: ANON, ...properties } })?.properties;
      expect(clean, event).toMatchObject(properties);
    }
  });

  it("sends nothing while held or paused, and again after it is released", () => {
    const s = sink();
    setSink(s);
    holdAnalytics(true);
    track.quickJumpOpened();
    holdAnalytics(false);
    track.quickJumpOpened();
    pauseAnalytics();
    track.quickJumpOpened();
    resumeAnalytics();
    track.quickJumpOpened();
    expect(s.calls).toHaveLength(2);
    expect(s.paused).toBe(1);
    expect(s.resumed).toBe(1);
  });

  it("pausing forgets the visitor first (reset), then stops PostHog, and twice does it once", () => {
    const s = sink();
    setSink(s);
    pauseAnalytics();
    pauseAnalytics();
    expect(s.resets).toBe(1);
    expect(s.paused).toBe(1);
    resumeAnalytics();
    resumeAnalytics();
    expect(s.resumed).toBe(1);
  });
});

describe("applyIdentity: a pseudonym, once per person", () => {
  const spy = () => {
    const identified: [string, unknown][] = [];
    const groups: [string, string][] = [];
    const calls = { resets: 0 };
    const s: Sink = {
      capture: () => undefined,
      identify: (id, properties) => void identified.push([id, properties]),
      group: (type, key) => void groups.push([type, key]),
      reset: () => void calls.resets++,
      pause: () => undefined,
      resume: () => undefined,
    };
    return { s, identified, groups, calls };
  };

  it("identifies by the pseudonym with the role as the only person property, and puts an agency in its group", () => {
    const { s, identified, groups } = spy();
    setSink(s);
    applyIdentity({ id: PSEUDONYM, role: "agency", agencyGroup: AGENCY_GROUP });
    expect(identified).toEqual([[PSEUDONYM, { role: "agency" }]]);
    expect(groups).toEqual([["agency", AGENCY_GROUP]]);
  });

  it("identifies the same person once, not on every render", () => {
    const { s, identified } = spy();
    setSink(s);
    applyIdentity({ id: PSEUDONYM, role: "nurse" });
    applyIdentity({ id: PSEUDONYM, role: "nurse" });
    expect(identified).toHaveLength(1);
  });

  it("never identifies by anything but a pseudonym", () => {
    const { s, identified, groups } = spy();
    setSink(s);
    for (const id of ["nurse-1", "maria@example.com", "Maria Lopez", ANON, ""]) applyIdentity({ id, role: "nurse" });
    applyIdentity({ id: PSEUDONYM, role: "agency", agencyGroup: "agency-a" });
    expect(identified).toEqual([[PSEUDONYM, { role: "agency" }]]);
    expect(groups).toEqual([]);
  });

  it("starts a fresh visitor when the person changes or signs out, so two people on one browser never join", () => {
    const { s, identified, calls } = spy();
    setSink(s);
    const other = "0123456789abcdef0123456789abcdef";
    applyIdentity({ id: PSEUDONYM, role: "nurse" });
    applyIdentity({ id: other, role: "nurse" });
    expect(calls.resets).toBe(1);
    expect(identified.map(([id]) => id)).toEqual([PSEUDONYM, other]);
    applyIdentity(undefined);
    expect(calls.resets).toBe(2);
    applyIdentity(undefined);
    expect(calls.resets).toBe(2);
  });

  it("does nothing while paused", () => {
    const { s, identified } = spy();
    setSink(s);
    pauseAnalytics();
    applyIdentity({ id: PSEUDONYM, role: "nurse" });
    expect(identified).toEqual([]);
  });
});

describe("clearStoredVisitor", () => {
  it("removes PostHog's visitor id from local storage and its cookie, and nothing of ours", () => {
    const items = new Map([["ph_phc_x_posthog", "{...}"], ["theme", "dark"], ["__ph_opt_in_out_phc_x", "0"]]);
    const storage = {
      get length() {
        return items.size;
      },
      key: (i: number) => [...items.keys()][i] ?? null,
      removeItem: (key: string) => void items.delete(key),
    };
    const writes: string[] = [];
    const document = {
      get cookie() {
        return "ph_phc_x_posthog=abc; session=keep; ph_other=1";
      },
      set cookie(value: string) {
        writes.push(value);
      },
    };
    clearStoredVisitor({ storage, document });
    expect([...items.keys()]).toEqual(["theme", "__ph_opt_in_out_phc_x"]);
    expect(writes.map((write) => write.split("=")[0])).toEqual(["ph_phc_x_posthog", "ph_other"]);
    expect(writes.every((write) => write.includes("Max-Age=0"))).toBe(true);
  });
});

describe("browserPrivacySignal: Global Privacy Control and Do Not Track", () => {
  it("is on for GPC, and for DNT in any of the places a browser puts it", () => {
    expect(browserPrivacySignal({ globalPrivacyControl: true })).toBe(true);
    expect(browserPrivacySignal({ doNotTrack: "1" })).toBe(true);
    expect(browserPrivacySignal({ doNotTrack: "yes" })).toBe(true);
    expect(browserPrivacySignal({ msDoNotTrack: "1" })).toBe(true);
    expect(browserPrivacySignal({}, { doNotTrack: "1" })).toBe(true);
  });

  it("is off when nothing says so", () => {
    expect(browserPrivacySignal(undefined)).toBe(false);
    expect(browserPrivacySignal({})).toBe(false);
    expect(browserPrivacySignal({ globalPrivacyControl: false, doNotTrack: "0" })).toBe(false);
    expect(browserPrivacySignal({ doNotTrack: null, msDoNotTrack: null }, { doNotTrack: "unspecified" })).toBe(false);
  });
});

describe("parsePreference", () => {
  it("reads the server's answer", () => {
    expect(parsePreference({ optOut: false, analyticsId: PSEUDONYM, agencyGroup: null })).toEqual({ optOut: false, analyticsId: PSEUDONYM, agencyGroup: null });
    expect(parsePreference({ optOut: true, analyticsId: null, agencyGroup: null })).toEqual({ optOut: true, analyticsId: null, agencyGroup: null });
  });

  it("refuses anything else, and an id that is not a pseudonym", () => {
    expect(parsePreference(undefined)).toBeUndefined();
    expect(parsePreference({ optOut: "no", analyticsId: null, agencyGroup: null })).toBeUndefined();
    expect(parsePreference({ optOut: false, analyticsId: "nurse-1", agencyGroup: null })).toBeUndefined();
    expect(parsePreference({ optOut: false, analyticsId: PSEUDONYM, agencyGroup: "agency-a" })).toBeUndefined();
    expect(parsePreference({ optOut: false })).toBeUndefined();
  });
});

describe("planAnalytics: whether anything runs", () => {
  const preference = { optOut: false, analyticsId: PSEUDONYM, agencyGroup: null };
  const plan = (input: Partial<Parameters<typeof planAnalytics>[0]>) =>
    planAnalytics({ signal: false, requireConsent: false, status: "signed-in", role: "nurse", preference, ...input });

  it("a browser privacy signal wins over everything: signed out, signed in, opted in, consent given", () => {
    for (const status of ["loading", "signed-out", "signed-in", "unreachable"] as const) {
      expect(plan({ signal: true, status }), status).toEqual({ kind: "off" });
    }
    expect(plan({ signal: true, requireConsent: true, preference: { ...preference, optOut: false } })).toEqual({ kind: "off" });
  });

  it("waits while the session is being checked", () => {
    expect(plan({ status: "loading", preference: "pending" })).toEqual({ kind: "wait" });
  });

  it("signed out: anonymous page views, or nothing when consent is required", () => {
    expect(plan({ status: "signed-out", role: undefined, preference: "pending" })).toEqual({ kind: "on" });
    expect(plan({ status: "signed-out", role: undefined, preference: "pending", requireConsent: true })).toEqual({ kind: "off" });
    expect(plan({ status: "unreachable", role: undefined, preference: "pending" })).toEqual({ kind: "off" });
  });

  it("signed in: nothing runs until the server has said what the person chose", () => {
    expect(plan({ preference: "pending" })).toEqual({ kind: "wait" });
    expect(plan({ preference: "failed" })).toEqual({ kind: "off" });
  });

  it("signed in and opted out: nothing runs", () => {
    expect(plan({ preference: { optOut: true, analyticsId: null, agencyGroup: null } })).toEqual({ kind: "off" });
  });

  it("signed in and measured: runs, named by the pseudonym, with the agency group for an agency", () => {
    expect(plan({})).toEqual({ kind: "on", identity: { id: PSEUDONYM, role: "nurse" } });
    expect(plan({ role: "agency", preference: { ...preference, agencyGroup: AGENCY_GROUP } })).toEqual({
      kind: "on",
      identity: { id: PSEUDONYM, role: "agency", agencyGroup: AGENCY_GROUP },
    });
  });

  it("signed in with no pseudonym (no secret on the server): runs anonymously, never named", () => {
    expect(plan({ preference: { optOut: false, analyticsId: null, agencyGroup: null } })).toEqual({ kind: "on" });
  });
});

describe("startAnalytics", () => {
  const fakePostHog = (optedOut = false) =>
    ({
      init: vi.fn(),
      capture: vi.fn(),
      identify: vi.fn(),
      group: vi.fn(),
      reset: vi.fn(),
      opt_out_capturing: vi.fn(),
      opt_in_capturing: vi.fn(),
      has_opted_out_capturing: vi.fn(() => optedOut),
    }) satisfies PostHogLike;

  it("with no key, never loads the library and sends nothing", async () => {
    const load = vi.fn(async () => fakePostHog());
    expect(await startAnalytics(undefined, load)).toBe(false);
    expect(await startAnalytics("", load)).toBe(false);
    expect(load).not.toHaveBeenCalled();
    expect(() => track.pageView()).not.toThrow();
  });

  it("with a key, starts PostHog with the privacy settings and routes events to it", async () => {
    const posthog = fakePostHog();
    expect(await startAnalytics("phc_test", async () => posthog)).toBe(true);
    expect(posthog.init).toHaveBeenCalledTimes(1);
    const [key, config] = posthog.init.mock.calls[0];
    expect(key).toBe("phc_test");
    expect(config).toMatchObject({
      api_host: "/ingest",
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
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_flags: true,
      save_referrer: false,
      before_send: sanitizeEvent,
    });
    track.quickJumpOpened();
    expect(posthog.capture).toHaveBeenCalledWith("quick_jump_opened", {});
    applyIdentity({ id: PSEUDONYM, role: "agency", agencyGroup: AGENCY_GROUP });
    expect(posthog.identify).toHaveBeenCalledWith(PSEUDONYM, { role: "agency" });
    expect(posthog.group).toHaveBeenCalledWith("agency", AGENCY_GROUP);
    resetAnalytics();
    expect(posthog.reset).toHaveBeenCalledTimes(1);
  });

  it("pausing stops PostHog and removes what it stored; resuming brings it back without an event of its own", async () => {
    const posthog = fakePostHog();
    await startAnalytics("phc_test", async () => posthog);
    pauseAnalytics();
    expect(posthog.reset).toHaveBeenCalledTimes(1);
    expect(posthog.opt_out_capturing).toHaveBeenCalledTimes(1);
    track.quickJumpOpened();
    expect(posthog.capture).not.toHaveBeenCalled();
    posthog.has_opted_out_capturing.mockReturnValue(true);
    resumeAnalytics();
    expect(posthog.opt_in_capturing).toHaveBeenCalledWith({ captureEventName: false });
  });

  it("a visitor who opted out earlier in this browser starts opted out, and a permitted start undoes it", async () => {
    const posthog = fakePostHog(true);
    await startAnalytics("phc_test", async () => posthog);
    expect(posthog.opt_in_capturing).toHaveBeenCalledWith({ captureEventName: false });
  });

  it("is never allowed to break the app when the library fails to load", async () => {
    expect(await startAnalytics("phc_test", async () => Promise.reject(new Error("blocked")))).toBe(false);
    expect(() => track.pageView()).not.toThrow();
  });

  it("keeps everything that reads the page switched off", () => {
    expect(POSTHOG_CONFIG.person_profiles).toBe("identified_only");
    expect(POSTHOG_CONFIG.disable_session_recording).toBe(true);
    expect(POSTHOG_CONFIG.autocapture).toBe(false);
    expect(POSTHOG_CONFIG.capture_heatmaps).toBe(false);
    expect(POSTHOG_CONFIG.disable_surveys).toBe(true);
    expect(POSTHOG_CONFIG.api_host).toBe("/ingest");
  });
});
