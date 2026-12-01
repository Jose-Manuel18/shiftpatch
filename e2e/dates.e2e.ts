import { expect, PEOPLE, section, signIn, test } from "./support/fixtures";

// The date picker of a list's bar (DESIGN.md "The date window"): a range clicked on the calendar, a quick choice, and the
// lists of things that happened, which send the device's time zone with their dates.

test.describe("the date picker", () => {
  test.use({ timezoneId: "America/Santo_Domingo" });

  test("a range clicked on the calendar narrows the agency's shifts and names the dates", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    const shifts = section(page, "Shifts");
    const button = shifts.getByRole("button", { name: /^Dates for shifts:/ });
    await expect(button).toHaveAccessibleName("Dates for shifts: All dates");
    await button.click();

    const panel = page.getByRole("dialog", { name: "Dates for shifts" });
    await panel.getByLabel("Month", { exact: true }).selectOption("9");
    await panel.getByLabel("Year", { exact: true }).selectOption("2026");
    // The second click before the first swaps them: the range is still Oct 2 to Oct 3.
    await panel.getByRole("button", { name: "Saturday, October 3, 2026" }).click();
    await panel.getByRole("button", { name: "Friday, October 2, 2026" }).click();
    await expect(panel).toContainText("Oct 2 – 3, 2026");
    await panel.getByRole("button", { name: "Apply" }).click();

    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/shifts\.from=2026-10-02&shifts\.to=2026-10-03/);
    await expect(button).toHaveAccessibleName("Dates for shifts: Oct 2 – 3, 2026");
    await expect(shifts.getByRole("group", { name: "Shifts" })).toContainText("dated 2026-10-02 to 2026-10-03");

    // The small cross beside the button shows every date again.
    await shifts.getByRole("button", { name: "Show all dates for shifts" }).click();
    await expect(button).toHaveAccessibleName("Dates for shifts: All dates");
    await expect(page).not.toHaveURL(/shifts\.from/);
  });

  test("Escape and a click outside close the panel and change nothing", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    const button = page.getByRole("button", { name: /^Dates for open shifts:/ });
    const panel = page.getByRole("dialog", { name: "Dates for open shifts" });
    await button.click();
    await panel.getByLabel("From", { exact: true }).fill("2026-11-05");
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await page.getByRole("heading", { name: "Open shifts" }).click();
    await expect(panel).toBeHidden();
    await expect(page).not.toHaveURL(/open\.from/);
  });

  test("the arrow keys move through the days", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await page.getByRole("button", { name: /^Dates for open shifts:/ }).click();
    const panel = page.getByRole("dialog", { name: "Dates for open shifts" });
    await panel.getByLabel("From", { exact: true }).fill("2026-10-01");
    await panel.getByRole("button", { name: "Thursday, October 1, 2026" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(panel.getByRole("button", { name: "Friday, October 2, 2026" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(panel.getByRole("button", { name: "Friday, October 9, 2026" })).toBeFocused();
    await page.keyboard.press("Enter");
    await panel.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/open\.from=2026-10-01&open\.to=2026-10-09/);
  });

  test("a quick choice on the audit log asks for that day on this device's clock", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    const audit = section(page, "Audit log");
    const asked = page.waitForRequest((request) => request.url().includes("/api/audit-log?") && request.url().includes("from="));
    await audit.getByRole("button", { name: /^Dates for the audit log:/ }).click();
    await page.getByRole("dialog", { name: "Dates for the audit log" }).getByRole("button", { name: "Today", exact: true }).click();
    const url = new URL((await asked).url());
    expect(url.searchParams.get("tz")).toBe("America/Santo_Domingo");
    expect(url.searchParams.get("from")).toBe(url.searchParams.get("to"));
    await expect(page).toHaveURL(/audit\.dates=today/);
    // The sign-in that opened this page was today, so the list is not empty, and the export carries the same window.
    await expect(page.getByTestId("audit-log-table").locator("tbody tr").first()).toBeVisible();
    await expect(audit.getByRole("link", { name: "Export CSV" })).toHaveAttribute("href", /from=.*tz=America%2FSanto_Domingo/);
  });

  test("cancellations, credentials and emails each have their own dates", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    for (const [heading, name] of [
      ["Cancellations", "cancellations"],
      ["Credentials", "credentials, by upload date"],
      ["Emails", "emails"],
    ]) {
      await expect(section(page, heading).getByRole("button", { name: `Dates for ${name}: All dates` })).toBeVisible();
    }
  });
});
