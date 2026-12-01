import type { Download, Page } from "@playwright/test";
import { expect, PEOPLE, section, shiftRow, signIn, test } from "./support/fixtures";

// Task I5: the Content-Security-Policy is enforced, and no main flow trips it. A violation is the browser refusing a script, a style, a
// font, an image or a request. Each one is caught two ways: the `securitypolicyviolation` event (it survives page loads because it is
// reported through a binding, not kept in the page) and the console line Chromium writes for it.

const PDF = { name: "license.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") };

async function watchViolations(page: Page): Promise<string[]> {
  const found: string[] = [];
  await page.exposeFunction("__reportCspViolation", (text: string) => found.push(text));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { __reportCspViolation: (text: string) => void }).__reportCspViolation(
        `${event.violatedDirective} blocked ${event.blockedURI || "inline"} at ${event.sourceFile || "page"}:${event.lineNumber} ${event.sample}`,
      );
    });
  });
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) found.push(`console: ${message.text()}`);
  });
  return found;
}

/** Waits for a download started in this tab or in a tab it opens (a link with `target="_blank"`). */
function nextDownload(page: Page): Promise<Download> {
  return new Promise((resolve) => {
    page.once("download", resolve);
    page.context().on("page", (opened) => opened.once("download", resolve));
  });
}

test.describe("Content-Security-Policy", () => {
  test("every page answer carries an enforced policy with a fresh nonce, and no unsafe-eval", async ({ request }) => {
    const nonces = new Set<string>();
    for (const path of ["/", "/", "/nurse", "/admin", "/agency", "/shifts/shift-1", "/no-such-page"]) {
      const response = await request.get(path, { maxRedirects: 0 });
      const policy = response.headers()["content-security-policy"];
      expect(policy, path).toBeTruthy();
      expect(response.headers()["content-security-policy-report-only"], path).toBeUndefined();
      expect(policy, path).toMatch(/^default-src 'self'; script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'; /);
      expect(policy, path).not.toContain("unsafe-eval");
      expect(policy, path).toContain("frame-ancestors 'none'");
      nonces.add(/'nonce-([^']+)'/.exec(policy)![1]);
    }
    // "/" was asked twice: seven answers, seven different nonces.
    expect(nonces.size).toBe(7);
  });

  test("API answers, even refusals and downloads, get the locked-down policy", async ({ request }) => {
    for (const path of ["/api/me", "/api/shifts", "/api/credentials/cred-1/file", "/api/audit-log/export", "/ingest/e", "/api/no-such-route"]) {
      const response = await request.get(path);
      expect(response.headers()["content-security-policy"], path).toBe("default-src 'none'; frame-ancestors 'none'");
    }
  });

  test("the nonce is on the page's own scripts, and an inline handler put into the page does not run", async ({ page }) => {
    const violations = await watchViolations(page);
    await page.goto("/");
    const nonce = await page.evaluate(() => (document.querySelector("script[nonce]") as HTMLScriptElement | null)?.nonce ?? "");
    expect(nonce).not.toBe("");
    // The proof that the policy is enforced and not only sent: an inline handler an attacker put in the page does not run.
    await page.evaluate(() => {
      document.body.insertAdjacentHTML("beforeend", '<img src="data:," onerror="window.__injected = true">');
    });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as unknown as { __injected?: boolean }).__injected === true)).toBe(false);
    await expect.poll(() => violations.length).toBeGreaterThan(0);
  });

  test("the sign-in page, the three role pages, a record page and the 404 page open in light and dark with no violation", async ({ page }) => {
    const violations = await watchViolations(page);
    await page.goto("/");
    await expect(page.getByTestId("login-submit-button")).toBeVisible();

    for (const person of [PEOPLE.nurse1, PEOPLE.agencyA, PEOPLE.admin]) {
      await signIn(page, person);
      for (const theme of ["Dark", "Light"] as const) {
        await page.getByRole("radio", { name: theme }).check({ force: true });
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme.toLowerCase());
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme.toLowerCase());
      }
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    }

    await signIn(page, PEOPLE.admin);
    await page.getByRole("radio", { name: "Dark" }).check({ force: true });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    for (const path of ["/", "/shifts/shift-1", "/nurses/nurse-1", "/agencies/agency-a", "/no-such-page"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    }
    expect(violations).toEqual([]);
  });

  test("the nurse flows (quick jump, claim, cancel, credential upload) trip no violation", async ({ page }) => {
    const violations = await watchViolations(page);
    await signIn(page, PEOPLE.nurse1);
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Search or jump to" })).toBeVisible();
    await page.keyboard.press("Escape");
    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    await section(page, "My shifts").getByTestId("shift-cancel-button").first().click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift cancelled");
    await page.getByTestId("credential-upload-input").setInputFiles(PDF);
    await page.getByTestId("credential-expiry-date-input").fill("2027-12-31");
    await page.getByRole("button", { name: "Upload credential" }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential uploaded");
    expect(violations).toEqual([]);
  });

  test("the admin flows (credential review, opening the file, both CSV exports, cancel) trip no violation", async ({ page }) => {
    const violations = await watchViolations(page);
    await signIn(page, PEOPLE.nurse2);
    await page.getByTestId("credential-upload-input").setInputFiles(PDF);
    await page.getByTestId("credential-expiry-date-input").fill("2027-12-31");
    await page.getByRole("button", { name: "Upload credential" }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential uploaded");

    await signIn(page, PEOPLE.admin);
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Search or jump to" })).toBeVisible();
    await page.keyboard.press("Escape");

    const credentials = section(page, "Credentials");
    const opened = nextDownload(page);
    await credentials.getByRole("link", { name: "license.pdf" }).click();
    expect((await opened).suggestedFilename()).toBe("license.pdf");
    // The preview frames a blob: copy of the file (frame-src blob:), with no violation.
    await credentials.getByRole("button", { name: /^Preview/ }).click();
    await expect(page.getByRole("dialog", { name: "license.pdf" }).locator("iframe")).toHaveAttribute("src", /^blob:/);
    await page.keyboard.press("Escape");
    await credentials.getByRole("button", { name: /^Approve/ }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential approved");

    for (const list of ["Audit log", "Timesheets"]) {
      const download = nextDownload(page);
      await section(page, list).getByRole("link", { name: "Export CSV" }).click();
      expect((await download).suggestedFilename()).toMatch(/\.csv$/);
    }

    const row = page.getByTestId("admin-dashboard-shift-table").getByRole("row").filter({ hasText: "shift-2" });
    await row.getByTestId("shift-cancel-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift cancelled");
    expect(violations).toEqual([]);
  });

  test("the agency flow (post a shift) trips no violation", async ({ page }) => {
    const violations = await watchViolations(page);
    await signIn(page, PEOPLE.agencyA);
    await page.getByRole("button", { name: /post/i }).first().click();
    await page.waitForLoadState("networkidle");
    expect(violations).toEqual([]);
  });
});
