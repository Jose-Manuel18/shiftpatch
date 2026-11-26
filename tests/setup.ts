import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, vi } from "vitest";
import * as schema from "@/db/schema";
import { seed } from "@/db/seed";

// Tests run on an in-memory Postgres with the real migrations, so CI needs no database service.
const testDb = drizzle(new PGlite({ extensions: { btree_gist } }), { schema });

vi.mock("@/db/client", () => ({ db: testDb }));

process.env.JWT_SECRET = "test-secret-test-secret-test-secret-1234";

beforeAll(() => migrate(testDb, { migrationsFolder: "drizzle" }));

beforeEach(async () => {
  // Fixed clock: nurse-1's credential expires 2027-01-01, so tests must not depend on today's date.
  vi.useFakeTimers({ now: new Date("2026-11-26T12:00:00Z"), toFake: ["Date"] });
  await seed(testDb as never);
});
