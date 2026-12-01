import { expect, PEOPLE, section, shiftRow, signIn, test } from "./support/fixtures";

const PDF = { name: "license.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") };

test.describe("nurse", () => {
  test("the open-shifts list holds the spec's two open shifts, each with a claim button", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await expect(page.getByTestId("shift-list-item")).toHaveCount(2);
    await expect(shiftRow(page, "shift-1")).toBeVisible();
    await expect(shiftRow(page, "shift-3")).toBeVisible();
    await expect(page.getByTestId("shift-claim-button")).toHaveCount(2);
  });

  test("a claim succeeds, even next to a shift the nurse holds (spec: nurse-1 holds shift-2 and claims shift-1, they touch at 07:00)", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    // The row leaves the open list and shows in My shifts, which has the cancel button.
    await expect(shiftRow(page, "shift-1")).toHaveCount(0);
    const mine = section(page, "My shifts");
    await expect(mine).toContainText("shift-1");
    await expect(mine).toContainText("shift-2");
    await expect(mine.getByTestId("shift-cancel-button")).toHaveCount(2);
  });

  test("a nurse sees no hint under the cancel pair of a shift that has started", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    const mine = section(page, "My shifts");
    await expect(mine).toContainText("shift-2");
    const reason = mine.getByLabel("Reason for cancelling shift-2");
    await expect(reason).toHaveValue("advance");
    await expect(mine.getByText("Shift started.", { exact: false })).toHaveCount(0);
    // Picking the other reason and coming back does not bring it either.
    await reason.selectOption("no-show");
    await reason.selectOption("advance");
    await expect(mine.getByText("Shift started.", { exact: false })).toHaveCount(0);
    // Her shift's own page has the same pair, and no hint.
    await page.goto("/shifts/shift-2");
    await expect(page.getByTestId("shift-cancel-button")).toBeVisible();
    await expect(page.getByText("Shift started.", { exact: false })).toHaveCount(0);
  });

  test("the nurse with the expired credential is refused, in the banner, and the shift stays open", async ({ page }) => {
    await signIn(page, PEOPLE.nurse2);
    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential expired, cannot claim shift");
    await expect(shiftRow(page, "shift-1")).toBeVisible();
    await expect(section(page, "My shifts")).not.toContainText("shift-1");
  });

  test("the claim button is never disabled, before or after a refusal", async ({ page }) => {
    await signIn(page, PEOPLE.nurse2);
    const buttons = page.getByTestId("shift-claim-button");
    await expect(buttons).toHaveCount(2);
    for (const button of await buttons.all()) await expect(button).toBeEnabled();
    await buttons.first().click();
    await expect(page.getByTestId("notification-banner")).toContainText("Credential expired");
    for (const button of await buttons.all()) await expect(button).toBeEnabled();
    // Pressing again is allowed and answers the same.
    await buttons.first().click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential expired, cannot claim shift");
  });

  test("the banner stays through searching, and goes at the next action", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    const banner = page.getByTestId("notification-banner");
    await expect(banner).toHaveText("Shift claimed");

    // A search is not an action: the banner stays.
    await section(page, "Open shifts").getByRole("searchbox").fill("shift-3");
    await expect(page.getByTestId("shift-list-item")).toHaveCount(1);
    await expect(banner).toHaveText("Shift claimed");

    // The next action replaces it, and there is still only one banner.
    await section(page, "My shifts").getByTestId("shift-cancel-button").first().click();
    await expect(banner).toHaveText("Shift cancelled");
    await expect(page.getByTestId("notification-banner")).toHaveCount(1);
  });

  test("cancel reopens the shift: it leaves My shifts and returns to the open list", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    const mine = section(page, "My shifts");
    await expect(mine).toContainText("shift-2");
    await mine.getByTestId("shift-cancel-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift cancelled");
    await expect(mine).not.toContainText("shift-2");
    await expect(shiftRow(page, "shift-2")).toBeVisible();
    await expect(page.getByTestId("shift-list-item")).toHaveCount(3);
  });

  test("a claimed shift can be claimed back after a cancel", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await section(page, "My shifts").getByTestId("shift-cancel-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift cancelled");
    await shiftRow(page, "shift-2").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    await expect(section(page, "My shifts")).toContainText("shift-2");
  });

  test("a credential uploads only when the button is pressed, never by itself, so a wrong date can be fixed first", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    const button = page.getByRole("button", { name: "Upload credential" });
    const banner = page.getByTestId("notification-banner");
    // Greyed out until a file and a date are both set.
    await expect(button).toBeDisabled();
    await page.getByTestId("credential-upload-input").setInputFiles(PDF);
    await expect(button).toBeDisabled();
    await page.getByTestId("credential-expiry-date-input").fill("2027-12-13");
    await expect(button).toBeEnabled();

    // Both set, and nothing goes up: the person still has time to see the wrong date and change it.
    await page.waitForTimeout(1500);
    await expect(banner).toHaveCount(0);
    const credentials = section(page, "Credential");
    await expect(credentials).not.toContainText("license.pdf");
    await page.getByTestId("credential-expiry-date-input").fill("2027-12-31");

    await button.click();
    await expect(banner).toHaveText("Credential uploaded");
    // It is pending until the admin approves it, with the date that was pressed, and the form is empty again.
    await expect(credentials).toContainText("license.pdf");
    await expect(credentials).toContainText("2027-12-31");
    await expect(credentials).not.toContainText("2027-12-13");
    await expect(credentials).toContainText("pending");
    await expect(page.getByTestId("credential-expiry-date-input")).toHaveValue("");
    await expect(button).toBeDisabled();
  });

  test("a credential opens on its own page, which says why the seed credential has no file", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await section(page, "Credential").getByRole("link", { name: "cred-1" }).click();
    await expect(page).toHaveURL(/\/credentials\/cred-1$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("cred-1");
    await expect(page.locator(".record-head")).toContainText("Approved. It covers shifts dated through 2027-01-01.");
    await expect(page.getByText("No file. This credential comes from the seed data, which gives only its expiry date.")).toBeVisible();
    await expect(page.getByText("Approved in the seed data. Nobody reviewed it in the app.")).toBeVisible();
  });

  test("another nurse's credential reads as not found, never as someone else's", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await page.goto("/credentials/cred-2");
    await expect(page.locator(".empty[role=alert]")).toContainText("Credential not found");
    await expect(page.getByText("James Cook")).toHaveCount(0);
  });

  test("a file the server refuses puts its exact words in the banner", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await page.getByTestId("credential-upload-input").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await page.getByTestId("credential-expiry-date-input").fill("2027-12-31");
    await page.getByRole("button", { name: "Upload credential" }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("File must be a PDF, JPG or PNG under 4 MB");
  });

  test("the page reads in a person's order: my shifts, open shifts, credential, timesheets, with every test ID there from the start", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await expect(page.getByTestId("shift-claim-button").first()).toBeVisible();
    // Nothing is behind a tab or a menu: all four sections and their test IDs are on the page with no click.
    for (const id of ["shift-list-item", "shift-claim-button", "shift-cancel-button", "credential-upload-input", "credential-expiry-date-input", "timesheet-table"]) {
      await expect(page.getByTestId(id).first()).toBeVisible();
    }
    const order = await page.locator("main section h2").allTextContents();
    expect(order).toEqual(["My shifts", "Open shifts", "Credential", "Timesheets"]);
    await expect(page.getByRole("navigation", { name: "On this page" }).getByRole("link")).toHaveText(["My shifts", "Open shifts", "Credential", "Timesheets"]);
  });

  test("on a desk the sections sit two by two, and on a phone they are one column in the same order", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await expect(page.getByTestId("shift-claim-button").first()).toBeVisible();
    const box = async (heading: string) => (await section(page, heading).boundingBox())!;

    await page.setViewportSize({ width: 1280, height: 800 });
    const [mine, open, credential, times] = [await box("My shifts"), await box("Open shifts"), await box("Credential"), await box("Timesheets")];
    // My shifts beside Open shifts, then Credential beside Timesheets under them.
    expect(Math.abs(mine.y - open.y)).toBeLessThan(2);
    expect(open.x).toBeGreaterThan(mine.x + mine.width);
    expect(Math.abs(credential.y - times.y)).toBeLessThan(2);
    expect(credential.y).toBeGreaterThan(Math.max(mine.y + mine.height, open.y + open.height));
    expect(Math.abs(credential.x - mine.x)).toBeLessThan(2);
    expect(Math.abs(times.x - open.x)).toBeLessThan(2);

    await page.setViewportSize({ width: 375, height: 740 });
    const tops = [];
    for (const heading of ["My shifts", "Open shifts", "Credential", "Timesheets"]) tops.push((await box(heading)).y);
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
    expect(new Set(tops).size).toBe(4);
  });

  test("a claim is seen moving: the shift leaves Open shifts and arrives beside it in My shifts", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, PEOPLE.nurse1);
    const mine = section(page, "My shifts");
    await expect(mine.locator(".shifts > li")).toHaveCount(1);
    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    const arrived = mine.locator(".shifts > li").filter({ hasText: "shift-1" });
    await expect(arrived).toBeVisible();
    // Both lists are on screen at once, so the nurse sees where the shift went without scrolling.
    await expect(arrived).toBeInViewport();
    await expect(section(page, "Open shifts").getByTestId("shift-list-item").first()).toBeInViewport();
  });

  test("a credential that blocks claims is said under the name, with the way to the Credential section", async ({ page }) => {
    await signIn(page, PEOPLE.nurse2);
    const notice = page.locator(".standing");
    await expect(notice).toContainText("Credential expired on 2026-06-01.");
    await expect(notice).toContainText("Claims for later shifts are refused until an admin approves a new one.");
    await expect(notice.getByRole("link", { name: "Go to Credential" })).toHaveAttribute("href", "#credential");
    // It is information. The claim buttons stay as they are.
    await expect(page.getByTestId("shift-claim-button")).toHaveCount(2);
    for (const button of await page.getByTestId("shift-claim-button").all()) await expect(button).toBeEnabled();
    // Its link goes to the Credential section, and the section links say so (not "Timesheets", which sits beside it).
    await notice.getByRole("link", { name: "Go to Credential" }).click();
    await expect(page).toHaveURL(/#credential$/);
    await expect(page.getByRole("navigation", { name: "On this page" }).getByRole("link", { name: "Credential" })).toHaveAttribute("aria-current", "location");
    await expect(page.getByTestId("credential-upload-input")).toBeInViewport();

    // In good standing there is no notice, only the line beside the id.
    await signIn(page, PEOPLE.nurse1);
    await expect(page.locator(".page-head")).toContainText("Credential approved. It covers shifts dated through 2027-01-01.");
    await expect(page.locator(".standing")).toHaveCount(0);
  });

  test("the timesheet shows the filled shift the nurse worked", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    const table = page.getByTestId("timesheet-table");
    await expect(table).toBeVisible();
    await expect(table).toContainText("2026-10-03");
    await expect(table).toContainText("shift-2");
  });
});
