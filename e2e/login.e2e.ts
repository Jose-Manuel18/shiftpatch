import { expect, PEOPLE, signIn, test } from "./support/fixtures";

test.describe("sign in at /", () => {
  for (const [role, person] of [
    ["nurse", PEOPLE.nurse1],
    ["agency", PEOPLE.agencyA],
    ["admin", PEOPLE.admin],
  ] as const) {
    test(`the ${role} signs in and lands on their own page`, async ({ page }) => {
      await signIn(page, person);
      await expect(page).toHaveURL(new RegExp(`${person.page}$`));
      await expect(page.getByRole("heading", { level: 1 })).toContainText(role === "admin" ? "All agencies" : person.name);
      // The page is the confirmation: no leftover banner after signing in.
      await expect(page.getByTestId("notification-banner")).toHaveCount(0);
    });
  }

  test("a wrong password shows the server's words in the banner and stays on /", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("login-email-input").fill(PEOPLE.nurse1.email);
    await page.getByTestId("login-password-input").fill("not-the-password");
    await page.getByTestId("login-submit-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Invalid email or password");
    await expect(page).toHaveURL(/\/$/);
    // The email stays, the password clears.
    await expect(page.getByTestId("login-email-input")).toHaveValue(PEOPLE.nurse1.email);
    await expect(page.getByTestId("login-password-input")).toHaveValue("");
  });

  test("an unknown email gets the very same message", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("login-email-input").fill("nobody@example.com");
    await page.getByTestId("login-password-input").fill("Trial2026!");
    await page.getByTestId("login-submit-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Invalid email or password");
  });

  test("the root shows the form even when signed in, and signing in again replaces the session", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await signIn(page, PEOPLE.admin);
    await expect(page).toHaveURL(/\/admin$/);
  });

  test("a signed-out visit to a role page is sent to /", async ({ page }) => {
    await page.goto("/nurse");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("login-submit-button")).toBeVisible();
  });

  test("the theme switcher is not on the sign-in page, and appears once signed in", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("group", { name: "Theme" })).toHaveCount(0);
    await signIn(page, PEOPLE.nurse1);
    await expect(page.getByRole("group", { name: "Theme" })).toBeVisible();
  });

  test("the password visibility toggle reveals and hides the password", async ({ page }) => {
    await page.goto("/");
    const input = page.getByTestId("login-password-input");
    await expect(input).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(input).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(input).toHaveAttribute("type", "password");
  });
});
