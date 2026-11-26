// Usage: pnpm db:migrate | pnpm db:seed [--production]   (needs DATABASE_URL)
// Seeding refuses the production database unless --production is passed, and a preview build never
// migrates it (see scripts/guard.ts).
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db } from "@/db/client";
import { seed } from "@/db/seed";
import { migrateTargetError, seedTargetError } from "./guard";

const [command, ...args] = process.argv.slice(2);
const urls = [process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED];
const refused =
  command === "seed" ? seedTargetError(urls, args) : command === "migrate" ? migrateTargetError(urls, process.env.VERCEL_ENV) : null;
if (refused) {
  console.error(refused);
  process.exit(1);
}

// Schema changes go through the direct connection when there is one. The client connects lazily, so this is in time.
process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (command === "migrate") await migrate(db, { migrationsFolder: "drizzle" });
else if (command === "seed") await seed(db);
else throw new Error(`Unknown command "${command}". Use "migrate" or "seed".`);
console.log(`db ${command}: done on ${new URL(process.env.DATABASE_URL ?? "").hostname.split(".")[0]}`);
await db.$client.end();
