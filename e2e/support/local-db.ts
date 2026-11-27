// The browser suite has its own Postgres. Nothing in e2e/ may reach any other database: the shared `dev` one,
// QA or production. Every connection the suite opens goes through `localDatabaseUrl`, which refuses a host
// that is not this machine (AGENTS.md "Commands": `pnpm db:seed` and `pnpm smoke` have the same kind of guard).

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function localDatabaseUrl(value: string | undefined): string {
  if (!value) throw new Error("E2E_DATABASE_URL is not set. Run the suite with `pnpm e2e`.");
  const url = new URL(value);
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(`Refusing to use ${url.hostname} for the browser tests: only a database on this machine is allowed.`);
  }
  return value;
}

export function databaseUrl(port: number): string {
  return `postgres://postgres:postgres@127.0.0.1:${port}/postgres`;
}

/** The ports `pnpm e2e` falls back to when it is not given free ones (it normally is). */
export const DEFAULT_APP_PORT = 3100;
export const DEFAULT_DB_PORT = 54329;
