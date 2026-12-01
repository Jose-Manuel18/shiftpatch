import { expect, PEOPLE, shiftRow, signIn, test } from "./support/fixtures";

test.describe("agency", () => {
  test("lists only its own shifts", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    await expect(page.getByTestId("shift-list-item")).toHaveCount(2);
    await expect(shiftRow(page, "shift-1")).toBeVisible();
    await expect(shiftRow(page, "shift-2")).toBeVisible();
    await expect(shiftRow(page, "shift-3")).toHaveCount(0);

    await signIn(page, PEOPLE.agencyB);
    await expect(page.getByTestId("shift-list-item")).toHaveCount(1);
    await expect(shiftRow(page, "shift-3")).toBeVisible();
    // Even with zero filled shifts, the required timesheet-table test ID stays in the DOM.
    await expect(page.getByTestId("timesheet-table")).toBeVisible();
  });

  test("the post button opens the form, the submit button posts, and the new shift is a row", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    await page.getByTestId("agency-post-shift-button").click();
    const form = page.getByRole("form", { name: "Post a shift" });
    await expect(form).toBeVisible();
    await form.getByLabel("Role").fill("CNA");
    await form.getByLabel("Date").fill("2026-12-05");
    await form.getByLabel("Start time").fill("07:00");
    await form.getByLabel("End time").fill("19:00");
    await page.getByTestId("agency-post-shift-submit-button").click();

    await expect(page.getByTestId("notification-banner")).toHaveText("Shift posted");
    await expect(page.getByTestId("shift-list-item")).toHaveCount(3);
    // New ids continue the seed.
    const posted = shiftRow(page, "shift-4");
    await expect(posted).toBeVisible();
    await expect(posted).toContainText("CNA");
    await expect(posted).toContainText("2026-12-05");
    await expect(posted).toContainText("07:00");
    await expect(posted).toContainText("open");
  });

  test("opening the form again only opens it, and it remembers the last role and times", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    await page.getByTestId("agency-post-shift-button").click();
    const form = page.getByRole("form", { name: "Post a shift" });
    await form.getByLabel("Role").fill("RN");
    await form.getByLabel("Date").fill("2026-12-05");
    await form.getByLabel("Start time").fill("07:00");
    await form.getByLabel("End time").fill("19:00");
    await page.getByTestId("agency-post-shift-submit-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift posted");

    // Opening again only opens: the form keeps the last role and times, and the date is empty.
    await page.getByTestId("agency-post-shift-button").click();
    await expect(form.getByLabel("Date")).toHaveValue("");
    await expect(form.getByLabel("Start time")).toHaveValue("07:00");
    await expect(page.getByTestId("agency-post-shift-button")).toBeVisible();
  });

  test("cancel on the filled shift reopens it", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    const row = shiftRow(page, "shift-2");
    await expect(row).toContainText("filled");
    await row.getByTestId("shift-cancel-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift cancelled");
    await expect(row).toContainText("open");
    await expect(row).not.toContainText("cancelled");
    await expect(row).toContainText("Nobody yet");
    await expect(row.getByTestId("shift-cancel-button")).toHaveCount(0);
  });

  test("Delete on an open shift asks once, Keep backs out, and Delete removes it (F18)", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    const row = shiftRow(page, "shift-1");
    // A filled shift has no Delete: it is cancelled first.
    await expect(shiftRow(page, "shift-2").getByRole("button", { name: "Delete shift-2" })).toHaveCount(0);

    await row.getByRole("button", { name: "Delete shift-1" }).click();
    await expect(row.getByRole("group", { name: "Delete shift-1?" })).toBeVisible();
    await row.getByRole("button", { name: "Keep" }).click();
    await expect(row.getByRole("group", { name: "Delete shift-1?" })).toHaveCount(0);
    await expect(row.getByRole("button", { name: "Delete shift-1" })).toBeFocused();

    await row.getByRole("button", { name: "Delete shift-1" }).click();
    await row.getByRole("group", { name: "Delete shift-1?" }).getByRole("button", { name: "Delete" }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift deleted");
    await expect(shiftRow(page, "shift-1")).toHaveCount(0);
    await expect(page.getByTestId("shift-list-item")).toHaveCount(1);
  });

  test("advance on a started shift shows a hint and still cancels", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    const row = shiftRow(page, "shift-2");
    const hint = row.getByText("Shift started. Pick advance only if notice came before the start.");
    await expect(row.getByRole("combobox")).toHaveValue("no-show");
    await expect(hint).toHaveCount(0);
    await row.getByRole("combobox").selectOption("advance");
    await expect(hint).toBeVisible();
    await row.getByTestId("shift-cancel-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift cancelled");
    await expect(row).toContainText("open");
  });

  test("the timesheet shows the filled shift", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    const table = page.getByTestId("timesheet-table");
    await expect(table).toBeVisible();
    await expect(table).toContainText("shift-2");
  });

  test("Shifts keeps the whole width, and the two records sit side by side on a wide desk and in one column under it", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    await expect(page.getByTestId("agency-post-shift-button")).toBeVisible();
    // Nothing is behind a tab or a menu: the three sections are on the page with no click, in the order they always had.
    expect(await page.locator("main section h2").allTextContents()).toEqual(["Shifts", "Cancellations", "Timesheets"]);
    await expect(page.getByTestId("timesheet-table")).toBeVisible();
    const box = async (id: string) => (await page.locator(`#${id}`).boundingBox())!;

    await page.setViewportSize({ width: 1280, height: 800 });
    let [shifts, cancellations, times] = [await box("shifts"), await box("cancellations"), await box("timesheets")];
    expect(Math.abs(cancellations.y - times.y)).toBeLessThan(2);
    expect(times.x).toBeGreaterThan(cancellations.x + cancellations.width);
    expect(cancellations.y).toBeGreaterThan(shifts.y + shifts.height);
    expect(shifts.width).toBeGreaterThan(cancellations.width + times.width);
    // Half a page still holds each table whole: neither scrolls sideways in its box.
    expect(await page.evaluate(() => [...document.querySelectorAll(".duo .scroll-x")].filter((el) => el.scrollWidth > el.clientWidth + 1).length)).toBe(0);

    for (const width of [1100, 375]) {
      await page.setViewportSize({ width, height: 800 });
      [shifts, cancellations, times] = [await box("shifts"), await box("cancellations"), await box("timesheets")];
      expect(cancellations.y, `${width} px`).toBeGreaterThan(shifts.y + shifts.height - 1);
      expect(times.y, `${width} px`).toBeGreaterThan(cancellations.y + cancellations.height - 1);
    }
  });

  test("a timesheet line says the role and the nurse under its date, and sorts by nurse from the bar", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    const row = page.getByTestId("timesheet-table").getByRole("row").filter({ hasText: "shift-2" });
    await expect(row).toContainText("LPN · Maria Lopez");
    const sort = page.locator("#timesheets").getByRole("combobox", { name: "Sort timesheets" });
    await expect(sort).toBeVisible();
    await sort.selectOption({ label: "Nurse A to Z" });
    await expect(page).toHaveURL(/times\.sort=nurseName/);
  });
});
