import type { Page } from "@playwright/test";
import { PEOPLE, expect, section, signIn, test } from "./support/fixtures";

// Task F7, the phone and accessibility half (docs/DESIGN.md "Phone and accessibility check"): no page scrolls sideways at
// phone and tablet widths, every touch target is 44 px, the pinned bar stays compact, and a keyboard keeps its place.

/** The page itself is no wider than the window. A table may scroll inside its own box. Returns any overflowing elements on failure. */
const pageOverflow = (page: Page) =>
  page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const sw = document.documentElement.scrollWidth;
    if (sw <= vw) return [];
    const wide: string[] = [`doc ${sw}>${vw}`];
    for (const el of document.querySelectorAll<HTMLElement>("*")) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 0.5 || r.left < -0.5) {
        wide.push(`${el.tagName}.${[...el.classList].join(".")}#${el.id} [${Math.round(r.left)}..${Math.round(r.right)}]`);
        if (wide.length >= 12) break;
      }
    }
    return wide;
  });

/** Every control on the page that is smaller than 44 by 44 px, named, so a failure says which. */
const smallTargets = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    for (const element of document.querySelectorAll<HTMLElement>("a[href], button, select, input:not([type=hidden])")) {
      // The skip link is off screen until it has focus. A radio or checkbox is as big as the label drawn around it.
      if (element.classList.contains("skip-link")) continue;
      const boxed = (element instanceof HTMLInputElement && ["radio", "checkbox"].includes(element.type) && element.closest("label")) || element;
      const box = boxed.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || getComputedStyle(element).visibility === "hidden") continue;
      if (box.width < 44 || box.height < 44) found.push(`${element.tagName} "${(element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 30)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
    return found;
  });

const ROLE_PAGES = [
  { person: PEOPLE.nurse1, ready: (page: Page) => page.getByTestId("shift-claim-button").first(), records: ["/shifts/shift-1"] },
  // The nurse whose credential expired: the notice under the name, with its link, is only on this nurse's page.
  { person: PEOPLE.nurse2, ready: (page: Page) => page.locator(".standing"), records: [] },
  { person: PEOPLE.agencyA, ready: (page: Page) => page.getByTestId("agency-post-shift-button"), records: ["/shifts/shift-2"] },
  { person: PEOPLE.admin, ready: (page: Page) => page.getByTestId("admin-shift-status-badge").first(), records: ["/shifts/shift-2", "/nurses/nurse-1", "/agencies/agency-a"] },
];

test("on a phone the sign-in card sits in the middle, not at the top", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("login-submit-button")).toBeVisible();
  // Measured until it settles, so a late font or a resize still being laid out cannot fail it.
  await expect(async () => {
    const card = await page.locator(".login-card").boundingBox();
    const footer = await page.locator(".login-footer").boundingBox();
    if (!card || !footer) throw new Error("the sign-in card or its footer is missing");
    const above = card.y;
    const below = footer.y - (card.y + card.height);
    expect(above).toBeGreaterThan(80);
    expect(Math.abs(above - below)).toBeLessThanOrEqual(2);
  }).toPass();
  // A window shorter than the card: the card starts under the top, whole, and the page scrolls.
  await page.setViewportSize({ width: 390, height: 420 });
  await expect(async () => {
    expect((await page.locator(".login-card").boundingBox())?.y).toBeGreaterThanOrEqual(30);
  }).toPass();
});

for (const width of [320, 375, 414]) {
  test(`at ${width} px no page scrolls sideways and every target is 44 px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/");
    await expect(page.getByTestId("login-submit-button")).toBeVisible();
    expect(await pageOverflow(page), "sign in").toEqual([]);
    expect(await smallTargets(page), "sign in").toEqual([]);

    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await pageOverflow(page), "/privacy").toEqual([]);
    expect(await smallTargets(page), "/privacy").toEqual([]);

    for (const { person, ready, records } of ROLE_PAGES) {
      await signIn(page, person);
      await expect(ready(page)).toBeVisible();
      await expect(page.locator(".skeleton-row")).toHaveCount(0);
      expect(await pageOverflow(page), person.page).toEqual([]);
      expect(await smallTargets(page), person.page).toEqual([]);
      for (const record of records) {
        await page.goto(record);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator(".skeleton-row, .skeleton")).toHaveCount(0);
        expect(await pageOverflow(page), record).toEqual([]);
        expect(await smallTargets(page), record).toEqual([]);
      }
    }
  });
}

// A tablet upright and on its side. Between the two a shift list restacks instead of scrolling the page.
for (const width of [768, 1024]) test(`at a tablet width (${width} px) no page scrolls sideways`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1024 });
  await page.goto("/");
  expect(await pageOverflow(page), "sign in").toEqual([]);
  for (const { person, ready, records } of ROLE_PAGES) {
    await signIn(page, person);
    await expect(ready(page)).toBeVisible();
    expect(await pageOverflow(page), person.page).toEqual([]);
    for (const record of records) {
      await page.goto(record);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await pageOverflow(page), record).toEqual([]);
    }
  }
});

test.describe("the bar on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("is compact while pinned, and opens its filters without pinning them", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    const open = section(page, "Open shifts");
    const bar = open.getByRole("group", { name: "Open shifts" });
    const filters = bar.getByRole("button", { name: "Filters" });
    // The date picker's button. Its panel holds the quick choices, the calendar and the From and To fields.
    const dates = bar.getByRole("button", { name: /^Dates for open shifts:/ });
    const height = async () => (await bar.boundingBox())?.height ?? 0;

    // Closed: "Filters", the search, then the count. The filters are not on screen, and the bar pins.
    await expect(filters).toHaveAttribute("aria-expanded", "false");
    await expect(bar.getByRole("searchbox")).toBeVisible();
    await expect(dates).toBeHidden();
    expect(await height()).toBeLessThanOrEqual(110);
    await expect(bar).toHaveCSS("position", "sticky");

    // Open: every filter shows, and the bar no longer pins, so it scrolls away with the list.
    await filters.click();
    await expect(filters).toHaveAttribute("aria-expanded", "true");
    await expect(dates).toBeVisible();
    await expect(bar).toHaveCSS("position", "static");

    // A custom range is what made the bar 300 px tall. Set one, close the filters: the bar is compact again and names the dates.
    await dates.click();
    const panel = page.getByRole("dialog", { name: "Dates for open shifts" });
    await expect(panel).toBeVisible();
    expect(await pageOverflow(page)).toEqual([]);
    await panel.getByLabel("From", { exact: true }).fill("2026-10-01");
    await panel.getByLabel("To", { exact: true }).fill("2026-10-31");
    await panel.getByRole("button", { name: "Apply" }).click();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/open\.from=2026-10-01/);
    await expect(dates).toHaveAccessibleName("Dates for open shifts: Oct 1 – 31, 2026");
    await filters.click();
    await expect(dates).toBeHidden();
    await expect(bar.getByRole("button", { name: "Filters, 1 on" })).toBeVisible();
    await expect(bar).toContainText("dated 2026-10-01 to 2026-10-31");
    expect(await height()).toBeLessThanOrEqual(110);
    await expect(bar).toHaveCSS("position", "sticky");

    // Escape shuts the date panel first, then closes the open filters and gives focus back to the button.
    await filters.click();
    await dates.click();
    await expect(page.getByRole("dialog", { name: "Dates for open shifts" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Dates for open shifts" })).toBeHidden();
    await expect(filters).toHaveAttribute("aria-expanded", "true");
    await expect(dates).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(filters).toHaveAttribute("aria-expanded", "false");
    await expect(filters).toBeFocused();
  });

  test("the quick jump closes with its own button", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await page.getByRole("button", { name: /Search or jump to/ }).click();
    const dialog = page.getByRole("dialog", { name: "Search or jump to" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Close search" }).click();
    await expect(dialog).toBeHidden();
  });
});

test.describe("keyboard", () => {
  test("the quick jump opens with Ctrl+K, closes with Escape, and gives focus back", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    const claim = page.getByTestId("shift-claim-button").first();
    await claim.focus();
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Search or jump to" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("combobox")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(claim).toBeFocused();

    // The same keys close it too.
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeHidden();
    await expect(claim).toBeFocused();
  });

  test("a slash puts the cursor in the search of the section being read", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await expect(page.getByTestId("shift-claim-button").first()).toBeVisible();
    await page.keyboard.press("/");
    // My shifts is the section being read at the top of the page, and since F20 it has a search of its own.
    await expect(section(page, "My shifts").getByRole("searchbox")).toBeFocused();
  });

  test("a claim made from the keyboard leaves focus in the list, on a row and not on a button", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    const open = section(page, "Open shifts");
    await open.getByTestId("shift-claim-button").first().focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
    await expect(open.getByTestId("shift-list-item")).toHaveCount(1);
    await expect(open.getByTestId("shift-list-item")).toBeFocused();
  });

  test("a sorted column says so: aria-sort in a table, in the button's name on a shift list, in the select where a list has no headings", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    const table = page.getByTestId("admin-dashboard-shift-table");
    await table.getByRole("button", { name: "Role" }).click();
    await expect(table.getByRole("columnheader", { name: "Role" })).toHaveAttribute("aria-sort", "ascending");
    await expect(table.getByRole("button", { name: "Role" })).toBeFocused();

    // The agency's shift list is a list with a heading row: the button says the order.
    await signIn(page, PEOPLE.agencyA);
    const shifts = section(page, "Shifts");
    await expect(shifts.getByRole("button", { name: "Shift, sorted descending" })).toBeVisible();
    await shifts.getByRole("button", { name: "Role" }).click();
    await expect(shifts.getByRole("button", { name: "Role, sorted ascending" })).toBeVisible();

    // The nurse's shift lists have no heading row at any width: the sort is a select in the bar, in plain words.
    await signIn(page, PEOPLE.nurse1);
    const open = section(page, "Open shifts");
    const sort = open.getByRole("combobox", { name: "Sort open shifts" });
    await expect(sort).toBeVisible();
    await expect(sort.locator("option:checked")).toHaveText("Soonest first");
    await sort.selectOption({ label: "Role A to Z" });
    await expect(page).toHaveURL(/open\.sort=role/);
    await expect(sort.locator("option:checked")).toHaveText("Role A to Z");
  });
});

test.describe("the banner is heard", () => {
  test("a success is a status inside a polite live region that is always in the page", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await expect(page.locator('[aria-live="polite"]').first()).toBeAttached();
    await page.getByTestId("shift-claim-button").first().click();
    const banner = page.getByTestId("notification-banner");
    await expect(banner).toHaveText("Shift claimed");
    await expect(banner).toHaveAttribute("role", "status");
    await expect(page.locator('[aria-live="polite"] > [data-testid="notification-banner"]')).toHaveCount(1);
  });

  test("a refusal is an alert with the server's exact words, outside the polite region", async ({ page }) => {
    await signIn(page, PEOPLE.nurse2);
    await page.getByTestId("shift-claim-button").first().click();
    const banner = page.getByTestId("notification-banner");
    await expect(banner).toHaveText("Credential expired, cannot claim shift");
    await expect(banner).toHaveAttribute("role", "alert");
    await expect(page.locator('[aria-live] [data-testid="notification-banner"]')).toHaveCount(0);
  });
});

test("with reduced motion nothing animates", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, PEOPLE.nurse1);
  await page.getByTestId("shift-claim-button").first().click();
  await expect(page.getByTestId("notification-banner")).toHaveText("Shift claimed");
  const moving = await page.evaluate(() =>
    [...document.querySelectorAll("*")].filter((element) => {
      const style = getComputedStyle(element);
      return style.animationName !== "none" || style.transitionDuration.split(",").some((time) => parseFloat(time) > 0);
    }).length,
  );
  expect(moving).toBe(0);
});
