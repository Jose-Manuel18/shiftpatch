import { expect, PASSWORD, PEOPLE, signIn, test } from "./support/fixtures";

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

  test("Delete takes an open shift off the table, and the audit log records it (F18)", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    const table = page.getByTestId("admin-dashboard-shift-table");
    const row = table.getByRole("row").filter({ hasText: "shift-3" });
    await row.getByRole("button", { name: "Delete shift-3" }).click();
    await row.getByRole("group", { name: "Delete shift-3?" }).getByRole("button", { name: "Delete" }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift deleted");
    await expect(table.getByRole("row").filter({ hasText: "shift-3" })).toHaveCount(0);
    await expect(page.getByTestId("audit-log-table")).toContainText("shift.delete");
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

  test("shows Updated time and silently refreshes a shift claimed in another session without dimming", async ({ page, request }) => {
    await signIn(page, PEOPLE.admin);
    const table = page.getByTestId("admin-dashboard-shift-table");
    const badge = table.getByRole("row").filter({ hasText: "shift-1" }).getByTestId("admin-shift-status-badge");
    await expect(badge).toHaveText("open");
    await expect(page.getByText(/Updated \d{2}:\d{2}:\d{2}\./)).toBeVisible();

    await page.evaluate(() => {
      const body = document.querySelector("#shifts .list-body");
      (window as unknown as { __busyCount: number }).__busyCount = 0;
      if (!body) return;
      new MutationObserver(() => {
        if (body.getAttribute("aria-busy") === "true") (window as unknown as { __busyCount: number }).__busyCount += 1;
      }).observe(body, { attributes: true, attributeFilter: ["aria-busy"] });
    });

    const login = await request.post("/api/auth/login", { data: { email: PEOPLE.nurse1.email, password: PASSWORD } });
    expect(login.ok()).toBe(true);
    const { token } = (await login.json()) as { token: string };
    const claim = await request.post("/api/shifts/shift-1/claim", { headers: { Authorization: `Bearer ${token}` } });
    expect(claim.ok()).toBe(true);

    // Wait past the 1 s focus dedupe window, then trigger the silent background refresh.
    await page.waitForTimeout(1100);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(badge).toHaveText("filled");
    const busyCount = await page.evaluate(() => (window as unknown as { __busyCount: number }).__busyCount);
    expect(busyCount).toBe(0);
  });
  test("an upload opens on its credential page, where the admin approves it", async ({ page }) => {
    await signIn(page, PEOPLE.nurse1);
    await page.getByTestId("credential-upload-input").setInputFiles({ name: "license.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
    await page.getByTestId("credential-expiry-date-input").fill("2027-12-31");
    await page.getByRole("button", { name: "Upload credential" }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential uploaded");
    await signIn(page, PEOPLE.admin);
    await page.goto("/credentials/cred-3");
    await expect(page.locator(".record-head")).toContainText("Maria Lopez's credential. Waiting for an admin.");
    await expect(page.getByRole("link", { name: "Open file" })).toBeVisible();
    await page.getByRole("button", { name: /^Approve cred-3/ }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential approved");
    await expect(page.locator(".record-head")).toContainText("Approved. It covers shifts dated through 2027-12-31.");
    await expect(page.getByText("Approved by Alex Kim")).toBeVisible();
  });

  test("the admin previews an upload in a dialog and approves it from there (F22)", async ({ page }) => {
    await signIn(page, PEOPLE.nurse2);
    await page.getByTestId("credential-upload-input").setInputFiles({ name: "license.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
    await page.getByTestId("credential-expiry-date-input").fill("2027-12-31");
    await page.getByRole("button", { name: "Upload credential" }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential uploaded");

    await signIn(page, PEOPLE.admin);
    const credentials = page.locator("section#credentials");
    const preview = credentials.getByRole("button", { name: /^Preview cred-3, James Cook/ });
    await preview.click();
    const dialog = page.getByRole("dialog", { name: "license.pdf" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("James Cook");
    await expect(dialog).toContainText("2027-12-31");
    await expect(dialog).toContainText("pending");
    // The file is a copy the page made itself, typed as a PDF: never the file route in a frame.
    const frame = dialog.locator("iframe");
    await expect(frame).toHaveAttribute("src", /^blob:/);
    await expect(frame).toHaveAttribute("title", "license.pdf, cred-3, James Cook");
    await expect(dialog.getByRole("link", { name: "Download" })).toHaveAttribute("href", "/api/credentials/cred-3/file");

    // Escape closes it and gives focus back to "Preview".
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(preview).toBeFocused();

    await preview.click();
    await dialog.getByRole("button", { name: /^Approve cred-3/ }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential approved");
    await expect(dialog).toHaveCount(0);
  });

  test("an image credential shows as an image, and the credential's page shows the file beside its facts (F22)", async ({ page }) => {
    // A real 1 x 1 PNG, so the browser can draw it.
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    await signIn(page, PEOPLE.nurse1);
    await page.getByTestId("credential-upload-input").setInputFiles({ name: "scan.png", mimeType: "image/png", buffer: png });
    await page.getByTestId("credential-expiry-date-input").fill("2027-12-31");
    await page.getByRole("button", { name: "Upload credential" }).click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Credential uploaded");

    await signIn(page, PEOPLE.admin);
    await page.locator("section#credentials").getByRole("button", { name: /^Preview cred-3/ }).click();
    const image = page.getByRole("dialog", { name: "scan.png" }).getByRole("img", { name: "scan.png, cred-3, Maria Lopez" });
    await expect(image).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(1);
    await page.keyboard.press("Escape");

    await page.goto("/credentials/cred-3");
    const file = page.locator("section#file");
    await expect(file.getByRole("heading", { name: "File" })).toBeVisible();
    await expect(file.getByRole("img", { name: "scan.png, cred-3, Maria Lopez" })).toHaveAttribute("src", /^blob:/);
  });

  test("a seed credential has no file, so it has no Preview (F22)", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    const credentials = page.locator("section#credentials");
    await credentials.getByRole("link", { name: /^all/ }).click();
    await expect(credentials).toContainText("cred-1");
    await expect(credentials.getByRole("button", { name: /^Preview/ })).toHaveCount(0);
  });

  test("the two lists the admin acts on keep the whole width, and the four records sit two by two on a wide desk", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    await expect(page.getByTestId("admin-shift-status-badge").first()).toBeVisible();
    // Nothing is behind a tab or a menu, and the order in the page is the one it always had.
    // F20: People, every person who signs in, closes the page.
    const order = ["Shifts", "Credentials", "Cancellations", "Audit log", "Timesheets", "Emails", "People"];
    expect(await page.locator("main section h2").allTextContents()).toEqual(order);
    await expect(page.getByRole("navigation", { name: "On this page" }).getByRole("link")).toHaveText(order);
    for (const id of ["admin-dashboard-shift-table", "audit-log-table", "timesheet-table"]) await expect(page.getByTestId(id)).toBeVisible();
    const box = async (id: string) => (await page.locator(`#${id}`).boundingBox())!;
    const all = async () => ({ shifts: await box("shifts"), credentials: await box("credentials"), cancellations: await box("cancellations"), audit: await box("audit-log"), times: await box("timesheets"), emails: await box("emails") });

    await page.setViewportSize({ width: 1280, height: 800 });
    let at = await all();
    expect(at.credentials.y).toBeGreaterThan(at.shifts.y + at.shifts.height);
    expect(Math.abs(at.credentials.width - at.shifts.width)).toBeLessThan(2);
    expect(at.cancellations.y).toBeGreaterThan(at.credentials.y + at.credentials.height);
    expect(Math.abs(at.cancellations.y - at.audit.y)).toBeLessThan(2);
    expect(at.audit.x).toBeGreaterThan(at.cancellations.x + at.cancellations.width);
    expect(Math.abs(at.times.y - at.emails.y)).toBeLessThan(2);
    expect(at.emails.x).toBeGreaterThan(at.times.x + at.times.width);
    expect(at.times.y).toBeGreaterThan(Math.max(at.cancellations.y + at.cancellations.height, at.audit.y + at.audit.height));
    // Half a page still holds each table whole: none scrolls sideways in its box.
    expect(await page.evaluate(() => [...document.querySelectorAll(".duo .scroll-x")].filter((el) => el.scrollWidth > el.clientWidth + 1).length)).toBe(0);

    for (const width of [1100, 375]) {
      await page.setViewportSize({ width, height: 800 });
      at = await all();
      const tops = [at.shifts.y, at.credentials.y, at.cancellations.y, at.audit.y, at.times.y, at.emails.y];
      expect([...tops].sort((a, b) => a - b), `${width} px`).toEqual(tops);
      expect(new Set(tops).size, `${width} px`).toBe(6);
    }
  });

  test("an audit line says who, then what under the name, and the bar sorts by action", async ({ page }) => {
    await signIn(page, PEOPLE.admin);
    const table = page.getByTestId("admin-dashboard-shift-table");
    await table.getByRole("row").filter({ hasText: "shift-2" }).getByTestId("shift-cancel-button").click();
    await expect(page.getByTestId("notification-banner")).toHaveText("Shift cancelled");
    const line = page.getByTestId("audit-log-table").getByRole("row").filter({ hasText: "shift.cancel" });
    await expect(line).toContainText("Alex Kim");
    await expect(line.getByRole("link", { name: "shift-2" })).toBeVisible();
    await expect(line).toContainText("ok");
    const sort = page.locator("#audit-log").getByRole("combobox", { name: "Sort the audit log" });
    await sort.selectOption({ label: "Action A to Z" });
    await expect(page).toHaveURL(/audit\.sort=action/);
  });
});
