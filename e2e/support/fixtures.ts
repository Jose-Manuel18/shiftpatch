import { test as base, expect, type Page } from "@playwright/test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { seed } from "../../src/db/seed";
import { DEFAULT_DB_PORT, databaseUrl, localDatabaseUrl } from "./local-db";

// The spec's sample people. All share one password.
export const PASSWORD = "Trial2026!";
export const PEOPLE = {
  nurse1: { email: "maria.lopez@example.com", name: "Maria Lopez", page: "/nurse" },
  nurse2: { email: "james.cook@example.com", name: "James Cook", page: "/nurse" },
  agencyA: { email: "admin@sunrisehealth.example", name: "Sunrise Health Staffing", page: "/agency" },
  agencyB: { email: "admin@metrocare.example", name: "Metro Care Partners", page: "/agency" },
  admin: { email: "alex.kim@example.com", name: "Alex Kim", page: "/admin" },
} as const;
export type Person = (typeof PEOPLE)[keyof typeof PEOPLE];

const url = localDatabaseUrl(process.env.E2E_DATABASE_URL ?? databaseUrl(Number(process.env.E2E_DB_PORT ?? DEFAULT_DB_PORT)));
const database = drizzle(url);

/** Loads the spec's seed data again: the same function `pnpm db:seed` runs, on the suite's own database only. */
export async function resetDatabase(): Promise<void> {
  await seed(database as never);
}

/** Sets one person's "Don't measure my use" choice straight in the suite's own database (`true` opted out, `null` never chose). */
export async function setAnalyticsChoice(userId: string, choice: boolean | null): Promise<void> {
  await database.execute(sql`update users set analytics_opt_out = ${choice} where id = ${userId}`);
}

export const test = base.extend<{ fresh: void }>({
  // Every test starts from the seed data, whatever ran before it.
  fresh: [
    async ({}, use) => {
      await resetDatabase();
      await use();
    },
    { auto: true },
  ],
});

export { expect };

/** Signs in at `/` through the form, the way a person does, and waits for the role's page. */
export async function signIn(page: Page, person: Person, password = PASSWORD): Promise<void> {
  await page.goto("/");
  await page.getByTestId("login-email-input").fill(person.email);
  await page.getByTestId("login-password-input").fill(password);
  await page.getByTestId("login-submit-button").click();
  await expect(page).toHaveURL(new RegExp(`${person.page}$`));
}

/** The open-shifts row (`shift-list-item`) of one shift, found by its id. */
export const shiftRow = (page: Page, id: string) => page.getByTestId("shift-list-item").filter({ hasText: id });

/** A section of a role page, by its heading. */
export const section = (page: Page, heading: string) => page.getByRole("region", { name: heading, exact: true });
