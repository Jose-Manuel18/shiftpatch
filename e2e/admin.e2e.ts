import { expect, PASSWORD, PEOPLE, signIn, test } from "./support/fixtures";

test.describe("admin", () => {
  test("sees every shift in the dashboard table, each with a status badge", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    const table = page.getByTestId("admin-dashboard-shift-table");
    await expect(table).toBeVisible();
    for (const id of ["shift-1", "shift-2", "shift-3"]) await expect(table.getByRole("row").filter({ hasText: id })).toHaveCount(1);

    const badges = page.getByTestId("admin-shift-status-badge");
    await expect(badges).toHaveCount(3);
    const row = (id: string) => table.getByRole("row").filter({ hasText: id }).getByTestId("admin-shift-status-badge");
    await expect(row("shift-1")).toHaveText("open");
    await expect(row("shift-2")).toHaveText("filled");
    await expect(row("shift-3")).toHaveText("open");
  });

  test("the audit log and the timesheets are on the page", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    await expect(page.getByTestId("audit-log-table")).toBeVisible();
    await expect(page.getByTestId("timesheet-table")).toBeVisible();
    await expect(page.getByTestId("timesheet-table")).toContainText("shift-2");
  });

  test("cancel works, the badge reads open, and cancellations plus audit log record it", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    const table = page.getByTestId("admin-dashboard-shift-table");
    const row = table.getByRole("row").filter({ hasText: "shift-2" });
    await row.getByTestId("shift-cancel-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift cancelled");
    await expect(row.getByTestId("admin-shift-status-badge")).toHaveText("open");
    await expect(row.getByTestId("shift-cancel-button")).toHaveCount(0);
    await expect(page.locator("#cancellations")).toContainText("shift-2");
    await expect(page.getByTestId("audit-log-table")).toContainText("shift-2");
  });

  test("a refused sign-in shows in the audit log as denied", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("login-email-input").fill(PEOPLE.nurse1.email);
    await page.getByTestId("login-password-input").fill("wrong");
    await page.getByTestId("login-submit-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Invalid email or password");

    await signIn(page, PEOPLE.admin);
    await expect(page.getByTestId("audit-log-table")).toContainText("denied");
  });

  test("shows Updated time and silently refreshes a shift claimed in another session without dimming", async ({ page, request }) => {
    await signIn(page, PEOPLE.admin);
    const table = page.getByTestId("admin-dashboard-shift-table");
    const badge = table.getByRole("row").filter({ hasText: "shift-1" }).getByTestId("admin-shift-status-badge");
    await expect(badge).toHaveText("open");
    await expect(page.getByText(/Updated \d{2}:\d{2}:\d{2}\./)).toBeVisible();

    await page.evaluate(() => {
      const body = document.querySelector("#shifts .list-body");
      (window as unknown as { __busyCount: number }).__busyCount = 0;
      if (!body) return;
      new MutationObserver(() => {
        if (body.getAttribute("aria-busy") === "true") (window as unknown as { __busyCount: number }).__busyCount += 1;
      }).observe(body, { attributes: true, attributeFilter: ["aria-busy"] });
    });

    const login = await request.post("/api/auth/login", { data: { email: PEOPLE.nurse1.email, password: PASSWORD } });
    expect(login.ok()).toBe(true);
    const { token } = (await login.json()) as { token: string };
    const claim = await request.post("/api/shifts/shift-1/claim", { headers: { Authorization: `Bearer ${token}` } });
    expect(claim.ok()).toBe(true);

    // Wait past the 1 s focus dedupe window, then trigger the silent background refresh.
    await page.waitForTimeout(1100);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(badge).toHaveText("filled");
    const busyCount = await page.evaluate(() => (window as unknown as { __busyCount: number }).__busyCount);
    expect(busyCount).toBe(0);
  });
  test("an upload opens on its credential page, where the admin approves it", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await page.getByTestId("credential-upload-input").setInputFiles({ name: "license.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
    await page.getByTestId("credential-expiry-date-input").fill("2027-12-31");
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential uploaded");
    await signIn(page, PEOPLE.admin);
    await page.goto("/credentials/cred-3");
    await expect(page.locator(".record-head")).toContainText("Maria Lopez's credential. Waiting for an admin.");
    await expect(page.getByRole("link", { name: "Open file" })).toBeVisible();
    await page.getByRole("button", { name: /^Approve cred-3/ }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential approved");
    await expect(page.locator(".record-head")).toContainText("Approved. It covers shifts dated through 2027-12-31.");
    await expect(page.getByText("Approved by Alex Kim")).toBeVisible();
  });
});
