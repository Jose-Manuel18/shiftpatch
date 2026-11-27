// A throwaway Postgres for the browser suite: PGlite (the same engine the unit tests use, with the same
// extensions) behind a TCP socket, so the app's `node-postgres` client talks to it like to any Postgres.
// It runs the real migrations and loads the spec's seed data, then waits. No Docker, no system install.
// Started by Playwright (see playwright.config.ts). Never touches any other database.

import { PGlite } from "@electric-sql/pglite";
import { btree_gin } from "@electric-sql/pglite/contrib/btree_gin";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { seed } from "../src/db/seed";
import * as schema from "../src/db/schema";

const port = Number(process.env.E2E_DB_PORT);
if (!Number.isInteger(port) || port <= 0) throw new Error("E2E_DB_PORT is not set. Run the suite with `pnpm e2e`.");

const pglite = await PGlite.create({ extensions: { btree_gin, btree_gist, pg_trgm } });
const db = drizzle(pglite, { schema });
await migrate(db, { migrationsFolder: "drizzle" });
await seed(db as never);

// Several connections, because the app's pool opens more than one, and there are two app servers (the second one has analytics on). The
// server takes turns between them and keeps a transaction on one connection until it ends.
const server = new PGLiteSocketServer({ db: pglite, port, host: "127.0.0.1", maxConnections: 40 });
await server.start();
console.log(`e2e database ready on 127.0.0.1:${port}`);

async function stop() {
  await server.stop();
  await pglite.close();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
