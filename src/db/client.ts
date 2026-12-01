import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * F20: the pool, sized for serverless. Each Vercel function instance keeps its own pool, and many instances run at once under load,
 * so a small pool per instance (5 by default) keeps the total under Neon's connection limit; Neon's pooled address (`-pooler`)
 * multiplexes them further. Idle connections close after 10 s, so a quiet instance does not hold a connection it no longer uses.
 * `PG_POOL_MAX` and `PG_IDLE_TIMEOUT_MS` override both (a whole number; anything else keeps the default).
 */
export function poolOptions(env: Record<string, string | undefined> = process.env) {
  const whole = (value: string | undefined, fallback: number, min: number) => {
    const n = Number(value?.trim());
    return value?.trim() && Number.isInteger(n) && n >= min ? n : fallback;
  };
  return {
    max: whole(env.PG_POOL_MAX, 5, 1),
    idleTimeoutMillis: whole(env.PG_IDLE_TIMEOUT_MS, 10_000, 0),
    connectionTimeoutMillis: 10_000,
  };
}

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return drizzle({ client: new Pool({ connectionString: url, ...poolOptions() }), schema });
}

export type Db = ReturnType<typeof connect>;

let instance: Db | undefined;

/** Lazy, so importing a route never opens a connection (builds and tests have no database URL). */
export const db = new Proxy({} as Db, {
  get: (_, key) => Reflect.get((instance ??= connect()), key),
});
