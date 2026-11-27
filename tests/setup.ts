import { PGlite } from "@electric-sql/pglite";
import { btree_gin } from "@electric-sql/pglite/contrib/btree_gin";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, vi } from "vitest";
import * as schema from "@/db/schema";
import { seed } from "@/db/seed";
import { recorder } from "./recorder";

// Tests run on an in-memory Postgres with the real migrations, so CI needs no database service.
// The logger is how the volume test sees the real queries. It does nothing unless the recorder is on.
const testDb = drizzle(new PGlite({ extensions: { btree_gin, btree_gist, pg_trgm } }), {
  schema,
  logger: { logQuery: (sql, params) => void (recorder.on && recorder.queries.push({ sql, params })) },
});

vi.mock("@/db/client", () => ({ db: testDb }));

process.env.JWT_SECRET = "test-secret-test-secret-test-secret-1234";

beforeAll(() => migrate(testDb, { migrationsFolder: "drizzle" }));

beforeEach(async () => {
  // Fixed clock, so "today" (timesheets, token expiry) is the same on every run.
  vi.useFakeTimers({ now: new Date("2026-11-26T12:00:00Z"), toFake: ["Date"] });
  if (!recorder.keepData) await seed(testDb as never);
});
