import { expect, PEOPLE, signIn, test } from "./support/fixtures";

// Task I7: the privacy page. What it says is in README, "Analytics"; here the page opens from the sign-in page and from the app, shows the
// "Don't measure my use" switch to someone signed in, and the switch is kept on the server. (The build has no analytics key: what is
// sent or not sent is in analytics-keyed.e2e.ts.)

test.describe("privacy page", () => {
  test("opens from the sign-in page, says what is measured and what never is, and asks a stranger to sign in for the switch", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
    for (const heading of ["What is measured", "How you are named", "What is never measured", "Why", "How to turn it off"]) {
      await expect(page.getByRole("heading", { level: 2, name: heading })).toBeVisible();
    }
    await expect(page.getByText("TB test results", { exact: false })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Don’t measure my use" })).toHaveCount(0);
    await expect(page.getByText("to change this setting", { exact: false })).toBeVisible();
    await page.getByRole("link", { name: "Back to sign in" }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("opens from the app's foot, and the switch is the person's own, kept on the server", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await page.getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL(/\/privacy$/);

    const box = page.getByRole("checkbox", { name: "Don’t measure my use" });
    await expect(box).not.toBeChecked();
    await box.check();
    await expect(page.getByTestId("notification-banner")).toHaveText("Your use is not measured");
    await expect(box).toBeChecked();
    const saved = await page.request.get("/api/me/analytics");
    expect(await saved.json()).toEqual({ optOut: true, analyticsId: null, agencyGroup: null });

    // It holds after a reload (the server has it), and for nobody else.
    await page.reload();
    await expect(page.getByRole("checkbox", { name: "Don’t measure my use" })).toBeChecked();
    await signIn(page, PEOPLE.nurse2);
    await page.goto("/privacy");
    await expect(page.getByRole("checkbox", { name: "Don’t measure my use" })).not.toBeChecked();

    await page.getByRole("checkbox", { name: "Don’t measure my use" }).check();
    await page.getByRole("checkbox", { name: "Don’t measure my use" }).uncheck();
    await expect(page.getByTestId("notification-banner")).toHaveText("Your use is measured");
    await page.getByRole("link", { name: "Back to your page" }).click();
    await expect(page).toHaveURL(/\/nurse$/);
  });
});
