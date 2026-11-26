// Usage: pnpm db:migrate | pnpm db:seed   (needs DATABASE_URL)
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db } from "@/db/client";
import { seed } from "@/db/seed";

// Schema changes go through the direct connection when there is one. The client connects lazily, so this is in time.
process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

const command = process.argv[2];
if (command === "migrate") await migrate(db, { migrationsFolder: "drizzle" });
else if (command === "seed") await seed(db);
else throw new Error(`Unknown command "${command}". Use "migrate" or "seed".`);
console.log(`db ${command}: done`);
await db.$client.end();
