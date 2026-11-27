// Stops `pnpm db:seed`, `pnpm smoke` and preview builds from changing the live app by accident.
// Production runs on the Neon branch "main". Local machines and the QA site (Vercel's Development
// and Preview environments) run on the branch "dev".

// The compute endpoint of Neon branch "main" (the live app). A host name, not a secret.
export const PRODUCTION_DATABASE_ENDPOINT = "ep-soft-water-bbrulb3i";
export const PRODUCTION_FLAG = "--production";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function unknownFlag(args: string[]): string | null {
  const flag = args.find((arg) => arg.startsWith("-") && arg !== PRODUCTION_FLAG);
  return flag ? `Unknown option "${flag}". The only option is ${PRODUCTION_FLAG}.` : null;
}

/** Why seeding these database addresses is refused, or null when it may go ahead. */
export function seedTargetError(urls: (string | undefined)[], args: string[]): string | null {
  const flagError = unknownFlag(args);
  if (flagError) return flagError;
  if (!urls.some(Boolean)) return "DATABASE_URL is not set. Run `vercel env pull .env.local`.";
  if (args.includes(PRODUCTION_FLAG)) return null;
  if (urls.some((url) => url?.includes(PRODUCTION_DATABASE_ENDPOINT))) {
    return (
      "Refusing to seed the production database: it wipes the live app. " +
      `Only the final live check does this, with \`pnpm db:seed ${PRODUCTION_FLAG}\`.`
    );
  }
  return null;
}

/**
 * Why migrating these database addresses is refused, or null when it may go ahead. A Vercel build
 * that is not production (`VERCEL_ENV` preview or development) must never reach the production
 * database: if Vercel's settings ever point a preview there again, its build stops here.
 */
export function migrateTargetError(urls: (string | undefined)[], vercelEnv: string | undefined): string | null {
  if (!vercelEnv || vercelEnv === "production") return null;
  if (urls.some((url) => url?.includes(PRODUCTION_DATABASE_ENDPOINT))) {
    return `A ${vercelEnv} build points at the production database. Stopping the build: check its DATABASE_URL in Vercel.`;
  }
  return null;
}

/** The app address to smoke, or why it is refused. */
export function smokeTargetError(args: string[]): { base: string } | { error: string } {
  const flagError = unknownFlag(args);
  if (flagError) return { error: flagError };
  const address = args.find((arg) => !arg.startsWith("-"));
  let url: URL;
  try {
    url = new URL(address ?? "");
  } catch {
    return { error: `Usage: pnpm smoke <base url> [${PRODUCTION_FLAG}]` };
  }
  const base = url.origin;
  if (LOCAL_HOSTS.has(url.hostname) || args.includes(PRODUCTION_FLAG)) return { base };
  return {
    error:
      `Refusing to smoke ${base}: it changes data, and only local apps are allowed by default. ` +
      `Pass ${PRODUCTION_FLAG} to smoke the live app.`,
  };
}
