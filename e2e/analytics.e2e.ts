import { expect, PEOPLE, section, shiftRow, signIn, test } from "./support/fixtures";

// With no `NEXT_PUBLIC_POSTHOG_KEY` (the suite builds without one), the app must not load PostHog or send anything to anyone: not on
// the sign-in page, not on a role page, not after a claim, a sign-out or a theme change. See README, "Analytics".

test.describe("analytics without a key", () => {
  test("sends nothing to /ingest, or anywhere outside the app, through a whole session", async ({ page, baseURL }) => {
    const outside: string[] = [];
    const ingest: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/ingest")) ingest.push(`${request.method()} ${url.pathname}`);
      if (url.origin !== new URL(baseURL ?? "http://localhost").origin && !request.url().startsWith("data:") && !request.url().startsWith("blob:")) outside.push(request.url());
    });

    await signIn(page, PEOPLE.nurse1);
    await page.getByRole("radio", { name: "Dark" }).check({ force: true });
    await shiftRow(page, "shift-1").getByTestId("shift-claim-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    await section(page, "My shifts").getByTestId("shift-cancel-button").first().click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift cancelled");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    // Let a late batch, if there were one, show up.
    await page.waitForTimeout(1500);

    expect(ingest).toEqual([]);
    expect(outside).toEqual([]);
    expect(await page.evaluate(() => "posthog" in window)).toBe(false);
  });

  test("the proxy answers 404 in the error shape for an address that is not on its list, and calls nobody", async ({ request }) => {
    for (const path of ["/ingest", "/ingest/flags", "/ingest/e", "/ingest/api/me"]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(404);
      expect(await response.json()).toEqual({ error: "Not found" });
    }
  });
});
