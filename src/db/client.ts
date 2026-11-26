import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return drizzle(url, { schema });
}

export type Db = ReturnType<typeof connect>;

let instance: Db | undefined;

/** Lazy, so importing a route never opens a connection (builds and tests have no database URL). */
export const db = new Proxy({} as Db, {
  get: (_, key) => Reflect.get((instance ??= connect()), key),
});
