import { expect, PEOPLE, signIn, test } from "./support/fixtures";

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
});
