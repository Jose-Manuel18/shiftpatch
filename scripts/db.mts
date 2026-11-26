// Usage: pnpm db:migrate | pnpm db:seed [--production] | pnpm db:check   (needs DATABASE_URL)
// db:check only runs the build guard below, without connecting. Preview builds that skip migrations
// run it, so no preview ever builds against the production database.
// Seeding refuses the production database unless --production is passed, and a preview build never
// migrates it (see scripts/guard.ts).
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db } from "@/db/client";
import { seed } from "@/db/seed";
import { migrateTargetError, seedTargetError } from "./guard";

const [command, ...args] = process.argv.slice(2);
const urls = [process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED];
const refused =
  command === "seed" ? seedTargetError(urls, args) : migrateTargetError(urls, process.env.VERCEL_ENV);
if (refused) {
  console.error(refused);
  process.exit(1);
}
if (command === "check") {
  console.log("db check: this build does not point at the production database");
  process.exit(0);
}

// Schema changes go through the direct connection when there is one. The client connects lazily, so this is in time.
process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (command === "migrate") await migrate(db, { migrationsFolder: "drizzle" });
else if (command === "seed") await seed(db);
else throw new Error(`Unknown command "${command}". Use "migrate" or "seed".`);
console.log(`db ${command}: done on ${new URL(process.env.DATABASE_URL ?? "").hostname.split(".")[0]}`);
await db.$client.end();
