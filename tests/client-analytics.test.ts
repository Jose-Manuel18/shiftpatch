import { afterEach, describe, expect, it, vi } from "vitest";
import {
  POSTHOG_CONFIG,
  refusalStatus,
  resetAnalytics,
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

/** What PostHog would hand to `before_send` for a page view: its own defaults, full of the page and the person. */
const rawPageView = () => ({
  uuid: "u1",
  event: "$pageview",
  timestamp: new Date(),
  properties: {
    token: "phc_test",
    distinct_id: "0190-anon",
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

describe("sanitizeEvent: the last gate before anything leaves the browser", () => {
  it("keeps a page view as a path with a placeholder, and nothing that names the page or the person", () => {
    const clean = sanitizeEvent(rawPageView());
    expect(clean?.event).toBe("$pageview");
    expect(clean?.properties.$pathname).toBe("/shifts/:id");
    expect(Object.keys(clean?.properties ?? {}).sort()).toEqual(
      ["$browser", "$device_id", "$device_type", "$is_identified", "$lib", "$lib_version", "$os", "$pathname", "$process_person_profile", "$session_id", "$window_id", "distinct_id", "token"].sort(),
    );
  });

  it("strips $current_url, the referrers, the title and every custom field, whatever they hold", () => {
    const text = JSON.stringify(sanitizeEvent(rawPageView()));
    for (const leak of ["Maria", "maria@", "shift-4", "Lopez", "license", "mail.example", "q=", "email", "app.example", "America/Chicago"]) {
      expect(text).not.toContain(leak);
    }
  });

  it("removes person properties ($set, $set_once, $unset)", () => {
    const clean = sanitizeEvent({ ...rawPageView(), $unset: ["email"] }) as Record<string, unknown>;
    expect(clean.$set).toBeUndefined();
    expect(clean.$set_once).toBeUndefined();
    expect(clean.$unset).toBeUndefined();
  });

  it("drops every event that is not ours: autocapture, identify, page leave, errors, vitals, heatmaps, dead clicks, flags", () => {
    for (const event of ["$autocapture", "$identify", "$pageleave", "$exception", "$web_vitals", "$$heatmap", "$dead_click", "$rageclick", "$set", "$create_alias", "$groupidentify", "$feature_flag_called", "$opt_in", "$snapshot", "made_up"]) {
      expect(sanitizeEvent({ event, properties: { $current_url: "https://app.example/?q=x" } })).toBeNull();
    }
    expect(sanitizeEvent(null)).toBeNull();
  });

  it("drops an inherited name such as constructor or toString", () => {
    expect(sanitizeEvent({ event: "constructor", properties: {} })).toBeNull();
    expect(sanitizeEvent({ event: "toString", properties: {} })).toBeNull();
  });

  it("keeps the properties of our events only when the value is one of the allowed words or numbers", () => {
    const keep = (event: string, properties: Record<string, unknown>) => sanitizeEvent({ event, properties })?.properties;
    expect(keep("signed_in", { role: "nurse" })).toEqual({ role: "nurse" });
    expect(keep("claim_refused", { status: 409, role: "agency" })).toEqual({ status: 409, role: "agency" });
    expect(keep("shift_cancelled", { reason: "no-show" })).toEqual({ reason: "no-show" });
    expect(keep("shifts_bulk_cancelled", { count: 3 })).toEqual({ count: 3 });
    expect(keep("credential_reviewed", { result: "rejected" })).toEqual({ result: "rejected" });
    expect(keep("export_downloaded", { list: "audit_log" })).toEqual({ list: "audit_log" });
    expect(keep("theme_changed", { theme: "dark" })).toEqual({ theme: "dark" });
    expect(keep("shift_claimed", {})).toEqual({});

    // Free text, ids, names and the wrong type never pass, even under a key we use.
    expect(keep("signed_in", { role: "Maria Lopez" })).toEqual({});
    expect(keep("signed_in", { role: "nurse", email: "maria@example.com", name: "Maria", nurseId: "nurse-1" })).toEqual({ role: "nurse" });
    expect(keep("claim_refused", { status: "409" })).toEqual({});
    expect(keep("claim_refused", { status: 200 })).toEqual({});
    expect(keep("claim_refused", { status: 409.5 })).toEqual({});
    expect(keep("shift_cancelled", { reason: "she is sick" })).toEqual({});
    expect(keep("shifts_bulk_cancelled", { count: -1 })).toEqual({});
    expect(keep("shifts_bulk_cancelled", { count: 5000 })).toEqual({});
    expect(keep("export_downloaded", { list: "timesheets?q=Maria" })).toEqual({});
    expect(keep("shift_posted", { shiftId: "shift-4", role: "RN" })).toEqual({});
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
  const sink = (): Sink & { calls: [string, Record<string, unknown>][]; resets: number } => {
    const calls: [string, Record<string, unknown>][] = [];
    const self = { calls, resets: 0, capture: (name: string, properties: Record<string, unknown>) => void calls.push([name, properties]), reset: () => void self.resets++ };
    return self;
  };

  it("does nothing while there is no sink (no key)", () => {
    expect(() => track.shiftClaimed()).not.toThrow();
    expect(() => resetAnalytics()).not.toThrow();
  });

  it("sends each event with its fixed properties and the viewer's role", () => {
    const s = sink();
    setSink(s);
    track.signedIn("agency");
    track.shiftClaimed();
    track.claimRefused(403);
    track.shiftCancelled("advance");
    track.shiftsBulkCancelled(4);
    track.shiftPosted();
    track.credentialUploaded();
    track.credentialReviewed("approved");
    track.exportDownloaded("timesheets");
    track.quickJumpOpened();
    track.themeChanged("system");
    track.pageView();
    expect(s.calls).toEqual([
      ["signed_in", { role: "agency" }],
      ["shift_claimed", { role: "agency" }],
      ["claim_refused", { status: 403, role: "agency" }],
      ["shift_cancelled", { reason: "advance", role: "agency" }],
      ["shifts_bulk_cancelled", { count: 4, role: "agency" }],
      ["shift_posted", { role: "agency" }],
      ["credential_uploaded", { role: "agency" }],
      ["credential_reviewed", { result: "approved", role: "agency" }],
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
    track.shiftClaimed();
    resetAnalytics();
    track.themeChanged("light");
    expect(s.calls).toEqual([["theme_changed", { theme: "dark" }], ["shift_claimed", { role: "nurse" }], ["theme_changed", { theme: "light" }]]);
    expect(s.resets).toBe(1);
  });

  it("only ever sends events the sanitizer lets through, with every property intact", () => {
    const s = sink();
    setSink(s);
    setViewerRole("admin");
    track.signedIn("nurse");
    track.claimRefused(409);
    track.shiftCancelled("no-show");
    track.shiftsBulkCancelled(2);
    track.credentialReviewed("rejected");
    track.exportDownloaded("audit_log");
    track.themeChanged("light");
    for (const [event, properties] of s.calls) {
      expect(sanitizeEvent({ event, properties })?.properties).toEqual(properties);
    }
  });
});

describe("refusalStatus", () => {
  it("is the HTTP status of a refusal, and nothing for a network failure or another error", () => {
    expect(refusalStatus({ status: 409 })).toBe(409);
    expect(refusalStatus({ status: 0 })).toBeUndefined();
    expect(refusalStatus({ status: 200 })).toBeUndefined();
    expect(refusalStatus(new Error("boom"))).toBeUndefined();
    expect(refusalStatus(undefined)).toBeUndefined();
  });
});

describe("startAnalytics", () => {
  const fakePostHog = () => ({ init: vi.fn(), capture: vi.fn(), reset: vi.fn() }) satisfies PostHogLike;

  it("with no key, never loads the library and sends nothing", async () => {
    const load = vi.fn(async () => fakePostHog());
    expect(await startAnalytics(undefined, load)).toBe(false);
    expect(await startAnalytics("", load)).toBe(false);
    expect(load).not.toHaveBeenCalled();
    expect(() => track.shiftClaimed()).not.toThrow();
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
      persistence: "memory",
      respect_dnt: true,
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      capture_dead_clicks: false,
      capture_heatmaps: false,
      capture_exceptions: false,
      disable_session_recording: true,
      disable_surveys: true,
      before_send: sanitizeEvent,
    });
    track.shiftClaimed();
    expect(posthog.capture).toHaveBeenCalledWith("shift_claimed", {});
    resetAnalytics();
    expect(posthog.reset).toHaveBeenCalledTimes(1);
  });

  it("is never allowed to break the app when the library fails to load", async () => {
    expect(await startAnalytics("phc_test", async () => Promise.reject(new Error("blocked")))).toBe(false);
    expect(() => track.shiftClaimed()).not.toThrow();
  });

  it("never calls identify or group: the settings and the module have no way to", () => {
    expect(POSTHOG_CONFIG.person_profiles).toBe("identified_only");
    const fake: PostHogLike = fakePostHog();
    expect(Object.keys(fake).sort()).toEqual(["capture", "init", "reset"]);
  });
});
