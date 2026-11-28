import type { Page } from "@playwright/test";
import { captured, capturedText, clearCapture, type Captured } from "./support/posthog";
import { expect, PEOPLE, setAnalyticsChoice, shiftRow, signIn, test } from "./support/fixtures";

// Task I7. These tests run against the SECOND app server (project "keyed"): the same build, started with a PostHog key and an analytics
// secret, with PostHog replaced by a file (e2e/support/posthog-capture.cjs). They check what a real browser and the real server send:
// a pseudonym and never an id, the business events from the server only, and nothing at all for someone who opted out or whose browser
// says so. Nothing ever reaches PostHog.

const PSEUDONYM = /^[0-9a-f]{32}$/;
/** PostHog sends in batches a few seconds apart. Long enough to see a late one. */
const FLUSH_MS = 4500;

// PostHog drops events from anything that looks like a bot (a headless browser, `navigator.webdriver`). The tests need the real library to
// send, so the browser says it is an ordinary one. Production settings are not touched.
test.use({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36" });
test.beforeEach(async ({ page }) => {
  clearCapture();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    // Headless Chromium also names itself "HeadlessChrome" in its client hints, which PostHog reads.
    Object.defineProperty(navigator, "userAgentData", { get: () => ({ brands: [{ brand: "Chromium", version: "130" }], mobile: false, platform: "Linux" }) });
  });
});

const serverEvents = () => captured().filter((event) => event.source === "server");
const browserEvents = () => captured().filter((event) => event.source === "browser");
const names = (events: Captured[]) => events.map((event) => event.event);
/** What PostHog keeps in this browser: its visitor id (local storage `ph_...` and the `ph_..._posthog` cookie). Its own opt-out flag (`__ph_opt_in_out_...`) holds no id and is not counted. */
const storedIds = (page: Page) =>
  page.evaluate(() => ({
    local: Object.keys(localStorage).filter((key) => key.startsWith("ph_")),
    cookies: document.cookie.split(";").map((part) => part.trim().split("=")[0]).filter((name) => name.startsWith("ph_")),
  }));

async function watchViolations(page: Page): Promise<string[]> {
  const found: string[] = [];
  await page.exposeFunction("__reportCspViolation", (text: string) => found.push(text));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { __reportCspViolation: (text: string) => void }).__reportCspViolation(`${event.violatedDirective} blocked ${event.blockedURI || "inline"}`);
    });
  });
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) found.push(`console: ${message.text()}`);
  });
  return found;
}

const NEVER = ["nurse-1", "nurse-2", "agency-a", "admin-1", "shift-1", "shift-3", "cred-", "Maria", "Lopez", "maria.lopez", "James", "Sunrise", "example.com", "Trial2026", "localhost", "?q="];

test.describe("a measured person", () => {
  test("the browser names them by a pseudonym, the server sends the business events once each, and nothing names anyone", async ({ page }) => {
    const violations = await watchViolations(page);
    await signIn(page, PEOPLE.nurse1);
    await expect.poll(() => names(browserEvents()), { timeout: 20_000 }).toContain("$identify");

    const identify = browserEvents().find((event) => event.event === "$identify")!;
    expect(identify.distinctId).toMatch(PSEUDONYM);
    expect(identify.set).toEqual({ role: "nurse" });

    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    await page.getByRole("radio", { name: "Dark" }).check({ force: true });
    await page.keyboard.press("Control+k");
    await page.keyboard.press("Escape");

    await expect.poll(() => names(serverEvents()), { timeout: 20_000 }).toEqual(["signed_in", "shift_claimed"]);
    await expect.poll(() => names(browserEvents()), { timeout: 20_000 }).toEqual(expect.arrayContaining(["$pageview", "theme_changed", "quick_jump_opened"]));

    // The server and the browser name the person the same way, so their events join up.
    for (const event of serverEvents()) expect(event.distinctId).toBe(identify.distinctId);
    expect(serverEvents()[1].properties).toMatchObject({ role: "nurse" });

    // Page views are path templates, with the role.
    const views = browserEvents().filter((event) => event.event === "$pageview");
    expect(views.map((event) => event.properties.$pathname)).toEqual(expect.arrayContaining(["/", "/nurse"]));
    expect(views.every((event) => event.properties.role === undefined || event.properties.role === "nurse")).toBe(true);

    // Only what we allow: no autocapture, no snapshot, no exception, no vitals.
    const allowed = ["$pageview", "$identify", "theme_changed", "quick_jump_opened", "export_downloaded", "signed_in", "shift_claimed"];
    expect(names(captured()).filter((name) => !allowed.includes(name))).toEqual([]);
    // The business events come from the server only: the browser has no copy.
    expect(names(browserEvents()).filter((name) => ["signed_in", "shift_claimed", "claim_refused", "shift_cancelled", "shift_posted", "credential_uploaded", "credential_reviewed"].includes(name))).toEqual([]);

    // The visitor id stays in this browser while they are measured.
    const stored = await storedIds(page);
    expect(stored.local.length + stored.cookies.length).toBeGreaterThan(0);

    const text = capturedText();
    for (const leak of NEVER) expect(text, leak).not.toContain(leak);
    expect(violations).toEqual([]);
  });

  test("an agency user's events carry the agency group, a pseudonym that is not their own", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    await expect.poll(() => names(serverEvents()), { timeout: 20_000 }).toEqual(["signed_in"]);
    await expect.poll(() => browserEvents().some((event) => event.event === "$pageview" && event.properties.$pathname === "/agency" && event.properties.$groups !== undefined), { timeout: 20_000 }).toBe(true);

    const group = (serverEvents()[0].properties.$groups as { agency: string }).agency;
    expect(group).toMatch(PSEUDONYM);
    expect(group).not.toBe(serverEvents()[0].distinctId);
    const view = browserEvents().find((event) => event.event === "$pageview" && event.properties.$pathname === "/agency")!;
    expect(view.properties.$groups).toEqual({ agency: group });
    for (const leak of [...NEVER, "Sunrise Health"]) expect(capturedText(), leak).not.toContain(leak);
  });

  test("signing out gives a fresh anonymous visitor: the next page view is not under the pseudonym", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await expect.poll(() => names(browserEvents()), { timeout: 20_000 }).toContain("$identify");
    const pseudonym = browserEvents().find((event) => event.event === "$identify")!.distinctId;
    await page.waitForTimeout(FLUSH_MS); // what was queued under the pseudonym goes out first
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    clearCapture();
    await page.getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect.poll(() => browserEvents().some((event) => event.event === "$pageview" && event.properties.$pathname === "/privacy"), { timeout: 20_000 }).toBe(true);
    expect(browserEvents().every((event) => event.distinctId !== pseudonym)).toBe(true);
    expect(browserEvents().find((event) => event.event === "$pageview" && event.properties.$pathname === "/privacy")!.properties.role).toBeUndefined();
  });
});

test.describe("someone who opted out", () => {
  test("nothing is sent for them: not by the browser, not by the server, and the visitor id is removed", async ({ page }) => {
    await setAnalyticsChoice("nurse-1", true);
    await signIn(page, PEOPLE.nurse1);
    await page.waitForTimeout(FLUSH_MS);
    // Before the sign-in, the page could not know who they are: at most the anonymous page view of the sign-in page went out.
    const before = captured().length;
    expect(captured().every((event) => event.source === "browser" && event.event === "$pageview" && event.properties.$pathname === "/" && event.properties.role === undefined)).toBe(true);

    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    await page.getByRole("radio", { name: "Dark" }).check({ force: true });
    await page.keyboard.press("Control+k");
    await page.keyboard.press("Escape");
    await page.goto("/shifts/shift-1");
    await page.goto("/nurse");
    await page.waitForTimeout(FLUSH_MS);

    expect(serverEvents()).toEqual([]);
    expect(names(captured())).not.toContain("$identify");
    expect(captured().length).toBe(before);
    expect(captured().every((event) => !PSEUDONYM.test(event.distinctId ?? ""))).toBe(true);
    for (const leak of NEVER) expect(capturedText(), leak).not.toContain(leak);
  });

  test("the switch on the privacy page stops everything at once, and turning it back on starts it again", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await expect.poll(() => names(serverEvents()), { timeout: 20_000 }).toEqual(["signed_in"]);
    await expect.poll(() => names(browserEvents()), { timeout: 20_000 }).toContain("$identify");

    await page.getByRole("link", { name: "Privacy" }).click();
    await page.getByRole("checkbox", { name: "Don’t measure my use" }).check();
    await expect(page.getByTestId("notification-banner")).toHaveText("Your use is not measured");
    await expect.poll(() => storedIds(page)).toEqual({ local: [], cookies: [] });
    await page.waitForTimeout(FLUSH_MS); // anything already queued
    clearCapture();

    await page.getByRole("link", { name: "Back to your page" }).click();
    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    await page.getByRole("radio", { name: "Dark" }).check({ force: true });
    await page.waitForTimeout(FLUSH_MS);
    expect(captured()).toEqual([]);

    await page.goto("/privacy");
    await page.getByRole("checkbox", { name: "Don’t measure my use" }).uncheck();
    await expect(page.getByTestId("notification-banner")).toHaveText("Your use is measured");
    await page.getByRole("link", { name: "Back to your page" }).click();
    await shiftRow(page, "shift-3").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    await expect.poll(() => names(serverEvents()), { timeout: 20_000 }).toEqual(["shift_claimed"]);
    await expect.poll(() => names(browserEvents()), { timeout: 20_000 }).toContain("$identify");
  });
});

test.describe("a browser that says Global Privacy Control", () => {
  test.use({ extraHTTPHeaders: { "Sec-GPC": "1" } });

  test("nothing is sent from the first page on, signed out or signed in, and nothing is stored", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "globalPrivacyControl", { value: true }));
    await signIn(page, PEOPLE.nurse1);
    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    await page.getByRole("radio", { name: "Dark" }).check({ force: true });
    await page.keyboard.press("Control+k");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(FLUSH_MS);
    expect(captured()).toEqual([]);
    expect(await storedIds(page)).toEqual({ local: [], cookies: [] });
  });

  test("the privacy page says so", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "globalPrivacyControl", { value: true }));
    await signIn(page, PEOPLE.nurse1);
    await page.goto("/privacy");
    await expect(page.getByText("Your browser is sending Global Privacy Control or Do Not Track", { exact: false })).toBeVisible();
  });
});

test.describe("a browser that says Do Not Track", () => {
  test.use({ extraHTTPHeaders: { DNT: "1" } });

  test("nothing is sent, signed out or signed in", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "doNotTrack", { value: "1" }));
    await signIn(page, PEOPLE.agencyA);
    await page.getByRole("radio", { name: "Dark" }).check({ force: true });
    await page.waitForTimeout(FLUSH_MS);
    expect(captured()).toEqual([]);
    expect(await storedIds(page)).toEqual({ local: [], cookies: [] });
  });
});
