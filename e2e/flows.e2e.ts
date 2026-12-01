// Flows that cross roles: one person acts, another sees it. Each starts from the seed data.
import { expect, PEOPLE, section, shiftRow, signIn, test } from "./support/fixtures";

const PDF = { name: "license.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") };

test.describe("across roles", () => {
  test("an agency posts a shift, a nurse claims it, the admin sees it filled", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    await page.getByTestId("agency-post-shift-button").click();
    const form = page.getByRole("form", { name: "Post a shift" });
    await form.getByLabel("Role").fill("RN");
    await form.getByLabel("Date").fill("2026-12-10");
    await form.getByLabel("Start time").fill("07:00");
    await form.getByLabel("End time").fill("19:00");
    await page.getByTestId("agency-post-shift-submit-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift posted");

    await signIn(page, PEOPLE.nurse1);
    await shiftRow(page, "shift-4").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");

    await signIn(page, PEOPLE.admin);
    const row = page.getByTestId("admin-dashboard-shift-table").getByRole("row").filter({ hasText: "shift-4" });
    await expect(row.getByTestId("admin-shift-status-badge")).toHaveText("filled");
    await expect(row).toContainText("Maria Lopez");
  });

  test("a claim writes two held emails, and the admin's Emails section shows them", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await shiftRow(page, "shift-3").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");

    await signIn(page, PEOPLE.admin);
    const emails = section(page, "Emails");
    await expect(emails).toContainText("Held, not sent");
    const rows = emails.getByRole("row");
    await expect(rows).toHaveCount(3); // the heading row and the two emails
    const toNurse = rows.filter({ hasText: "You're booked: RN shift with Metro Care Partners on 2026-10-04" });
    await expect(toNurse).toContainText("maria.lopez@example.com");
    await expect(toNurse).toContainText("held");
    await expect(toNurse).toContainText("Reserved address");
    const toAgency = rows.filter({ hasText: "Maria Lopez claimed your RN shift on 2026-10-04" });
    await expect(toAgency).toContainText("admin@metrocare.example");
    await expect(emails).toContainText("Showing 2 of 2");

    // The subject opens to the exact text, with the times as stored.
    await toNurse.locator("summary").click();
    await expect(toNurse).toContainText("Time: 19:00 to 07:00 (ends the next day)");

    // Search and the kind filter run on the server and keep to the address.
    await emails.getByRole("searchbox", { name: "Search emails" }).fill("metrocare");
    await expect(emails).toContainText("Showing 1 of 1");
    await expect(page).toHaveURL(/emails\.q=metrocare/);
  });

  test("a shift that overlaps one the nurse holds is refused, and the banner says so", async ({ page }) => {
    // nurse-1 holds shift-2 (2026-10-03, 07:00 to 19:00). This one runs inside it.
    await signIn(page, PEOPLE.agencyA);
    await page.getByTestId("agency-post-shift-button").click();
    const form = page.getByRole("form", { name: "Post a shift" });
    await form.getByLabel("Role").fill("RN");
    await form.getByLabel("Date").fill("2026-10-03");
    await form.getByLabel("Start time").fill("10:00");
    await form.getByLabel("End time").fill("14:00");
    await page.getByTestId("agency-post-shift-submit-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift posted");

    await signIn(page, PEOPLE.nurse1);
    await shiftRow(page, "shift-4").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift overlaps with a shift you already hold");
    await expect(shiftRow(page, "shift-4")).toBeVisible();
  });

  test("only one nurse wins a shift: once claimed it is gone from the other nurse's list", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await shiftRow(page, "shift-3").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");

    await signIn(page, PEOPLE.nurse2);
    await expect(shiftRow(page, "shift-3")).toHaveCount(0);
  });

  test("an upload stays pending, so claims stay refused until the admin approves it", async ({ page }) => {
    await signIn(page, PEOPLE.nurse2);
    await page.getByTestId("credential-upload-input").setInputFiles(PDF);
    await page.getByTestId("credential-expiry-date-input").fill("2027-12-31");
    await page.getByRole("button", { name: "Upload credential" }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential uploaded");
    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential expired, cannot claim shift");

    await signIn(page, PEOPLE.admin);
    const credentials = section(page, "Credentials");
    await expect(credentials).toContainText("license.pdf");
    await credentials.getByRole("button", { name: /^Approve/ }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential approved");

    await signIn(page, PEOPLE.nurse2);
    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
  });
});
