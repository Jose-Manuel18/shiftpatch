import type { APIRequestContext } from "@playwright/test";
import { expect, PASSWORD, PEOPLE, section, signIn, test } from "./support/fixtures";

// F20: lists built for 10,000 nurses and 10,000 agencies. Every list opens on 5 rows; the pager is always in the bar above it,
// with rows per page, page numbers and, past 7 pages, "Go to page"; Quick Jump keeps an agency in its own shifts and says when
// there are more results than it shows; the admin pages through every person.

async function tokenFor(request: APIRequestContext, email: string): Promise<string> {
  const login = await request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(login.ok()).toBe(true);
  return ((await login.json()) as { token: string }).token;
}

/** Posts `count` open shifts for an agency through the spec's own route. */
async function postShifts(request: APIRequestContext, email: string, count: number): Promise<void> {
  const token = await tokenFor(request, email);
  for (let i = 0; i < count; i++) {
    const day = String((i % 28) + 1).padStart(2, "0");
    const response = await request.post("/api/shifts", { headers: { Authorization: `Bearer ${token}` }, data: { role: "CNA", date: `2026-12-${day}`, startTime: "07:00", endTime: "19:00" } });
    expect(response.status()).toBe(201);
  }
}

test.describe("pagination (F20)", () => {
  test("a list opens on 5 rows, and the pager is there even with one page", async ({ page }) => {
    await signIn(page, PEOPLE.agencyA);
    const shifts = section(page, "Shifts");
    const bar = shifts.getByRole("group", { name: "Shifts" });
    await expect(bar.getByRole("combobox", { name: "Rows per page, shifts" })).toHaveValue("5");
    const pager = bar.getByRole("navigation", { name: "Pages of shifts" });
    await expect(pager).toBeVisible();
    await expect(pager.locator('[aria-current="page"]')).toHaveText("1");
    // One page: the arrows are drawn muted, and nothing in the pager is a link that leads nowhere.
    await expect(pager.getByRole("link")).toHaveCount(0);
    const options = await bar.getByRole("combobox", { name: "Rows per page, shifts" }).locator("option").allTextContents();
    expect(options).toEqual(["5 rows", "10 rows", "15 rows", "25 rows", "50 rows", "100 rows"]);
  });

  test("page numbers, rows per page and Go to page all live in the address", async ({ page, request }) => {
    await postShifts(request, PEOPLE.agencyA.email, 40); // 42 shifts: 9 pages of 5
    await signIn(page, PEOPLE.agencyA);
    const shifts = section(page, "Shifts");
    const bar = shifts.getByRole("group", { name: "Shifts" });
    const pager = bar.getByRole("navigation", { name: "Pages of shifts" });
    await expect(shifts.getByTestId("shift-list-item")).toHaveCount(5);
    await expect(bar).toContainText("Showing 1–5 of 42");
    await expect(pager.locator('[aria-current="page"]')).toHaveText("1");
    await expect(pager.getByRole("link", { name: "Page 9 of shifts" })).toBeVisible();

    await pager.getByRole("link", { name: "Page 2 of shifts" }).click();
    await expect(page).toHaveURL(/shifts\.page=2/);
    await expect(pager.locator('[aria-current="page"]')).toHaveText("2");
    await expect(bar).toContainText("Showing 6–10 of 42");
    // Focus stays in the pager, on the page now shown.
    await expect(pager.locator('[aria-current="page"]')).toBeFocused();

    const jump = bar.getByRole("textbox", { name: /Go to page, shifts/ });
    await jump.fill("7");
    await jump.press("Enter");
    await expect(page).toHaveURL(/shifts\.page=7/);
    await expect(bar).toContainText("Showing 31–35 of 42");
    await jump.fill("99");
    await jump.press("Enter");
    await expect(page).toHaveURL(/shifts\.page=9/);
    await expect(bar).toContainText("Showing 41–42 of 42");

    await bar.getByRole("combobox", { name: "Rows per page, shifts" }).selectOption("15");
    await expect(page).toHaveURL(/shifts\.rows=15/);
    await expect(page).not.toHaveURL(/shifts\.page=/);
    await expect(shifts.getByTestId("shift-list-item")).toHaveCount(15);
    await expect(pager.getByRole("link", { name: "Page 3 of shifts" })).toBeVisible();
    // 3 pages: no "Go to page".
    await expect(bar.getByRole("textbox", { name: /Go to page/ })).toHaveCount(0);

    await bar.getByRole("combobox", { name: "Rows per page, shifts" }).selectOption("10");
    await expect(page).toHaveURL(/shifts\.rows=10/);
    await expect(shifts.getByTestId("shift-list-item")).toHaveCount(10);
    await page.reload();
    await expect(shifts.getByTestId("shift-list-item")).toHaveCount(10);
  });
});

test.describe("Quick Jump (F20)", () => {
  test("an agency finds only its own shifts", async ({ page }) => {
    await signIn(page, PEOPLE.agencyB);
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Search or jump to" });
    await dialog.getByRole("combobox").fill("shift");
    const results = dialog.getByRole("listbox", { name: "Results" });
    await expect(results.getByRole("option", { name: /shift-3/ })).toBeVisible();
    await expect(results.getByRole("option", { name: /shift-1\b/ })).toHaveCount(0);
    await expect(results.getByRole("option", { name: /shift-2\b/ })).toHaveCount(0);
  });

  test("says how many there are when it shows only some", async ({ page, request }) => {
    await postShifts(request, PEOPLE.agencyA.email, 10);
    await signIn(page, PEOPLE.admin);
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Search or jump to" });
    await dialog.getByRole("combobox").fill("shift-");
    await expect(dialog).toContainText("Shifts · showing 6 of 13");
  });
});

test.describe("the admin's People list (F20)", () => {
  test("pages through every person, by role and by name, id or email, and opens their page", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    const people = section(page, "People");
    await expect(people).toBeVisible();
    const bar = people.getByRole("group", { name: "People" });
    await expect(bar).toContainText("Showing 5 of 5");
    await bar.getByRole("link", { name: /^nurses/ }).click();
    await expect(page).toHaveURL(/people\.role=nurse/);
    await expect(people.getByRole("row")).toHaveCount(3); // the heading row and two nurses
    await people.getByRole("searchbox", { name: "Search people" }).fill("metrocare");
    await expect(page).toHaveURL(/people\.q=metrocare/);
    await bar.getByRole("link", { name: /^all/ }).click();
    await expect(people.getByRole("row").filter({ hasText: "Metro Care Partners" })).toHaveCount(1);
    await expect(people.getByRole("row")).toHaveCount(2);
    await people.getByRole("link", { name: "Metro Care Partners" }).click();
    await expect(page).toHaveURL(/\/agencies\/agency-b$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Metro Care Partners");
    // The agency's record page now has its cancellations too.
    await expect(section(page, "Cancellations")).toBeVisible();
  });
});
