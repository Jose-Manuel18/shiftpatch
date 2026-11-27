// Usage: DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/volume pnpm db:volume
// F7. Applies the migrations, WIPES the database, loads the spec's seed data and then the volume (scripts/volume.ts):
// 20 more agencies, 10,000 nurses, 50,000 shifts over three years, about 12,000 credentials in every review state,
// 5,000 cancellations, 100,000 audit rows and 50,000 emails. The timesheets follow from the filled shifts dated today or earlier.
//
// Only a database on this machine is allowed (localhost, a loopback address or a Unix socket). Unlike `pnpm db:seed`,
// this does NOT read `.env.local`, so the shared `dev` database (it backs the QA site) can never be picked up by accident,
// and there is no `--production` flag.
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { volumeTargetError } from "./guard";
import { FULL_SIZE, loadVolume } from "./volume";

const refused = volumeTargetError(process.env.DATABASE_URL);
if (refused || process.argv.length > 2) {
  console.error(refused ?? `Unexpected argument "${process.argv[2]}": this command takes none.`);
  process.exit(1);
}

// Imported only now, so a refused address never opens a connection.
const { db } = await import("@/db/client");
const started = performance.now();
await migrate(db, { migrationsFolder: "drizzle" });
await loadVolume(db, FULL_SIZE);
// The planner must see a full database's statistics, and the bulk inserts leave the trigram indexes with long pending lists.
// Autovacuum does the same in production. Not inside the transaction: `vacuum` cannot run in one.
await db.$client.query("vacuum analyze");

const { rows } = await db.$client.query<{ table: string; rows: string }>(`
  select 'users' as table, count(*) as rows from users union all
  select 'shifts', count(*) from shifts union all
  select 'filled shifts', count(*) from shifts where status = 'filled' union all
  select 'timesheets (filled, dated today or earlier)', count(*) from shifts where status = 'filled' and date <= current_date union all
  select 'credentials', count(*) from credentials union all
  select 'cancellations', count(*) from cancellations union all
  select 'audit log', count(*) from audit_log union all
  select 'emails', count(*) from email_log`);
for (const row of rows) console.log(`${row.table.padEnd(46)} ${Number(row.rows).toLocaleString("en-US")}`);
console.log(`db volume: done in ${((performance.now() - started) / 1000).toFixed(1)} s on ${new URL(process.env.DATABASE_URL ?? "").hostname || "a local socket"}`);
await db.$client.end();
