import { asc, desc, type AnyColumn, type SQL } from "drizzle-orm";
import { z } from "zod";
import { auditRefusal } from "./audit";

/** Thrown anywhere in a route to answer with that status and `{ "error": message }`. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const json = (body: unknown, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers });

/** The Postgres error code behind a failed query, if any. Drizzle wraps the driver's error in `cause`. */
export function pgErrorCode(error: unknown): string | undefined {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && "code" in cause && typeof cause.code === "string" ? cause.code : undefined;
}

/** Each route file exports this for the methods it does not handle, so that also answers in the error shape. */
export const methodNotAllowed = () => json({ error: "Method not allowed" }, 405);

/** Wraps a route handler so every failure answers `{ "error": "<message>" }` (AGENTS.md rule 7). */
export function route<Args extends unknown[]>(handler: (request: Request, ...args: Args) => Promise<Response>) {
  return async (request: Request, ...args: Args): Promise<Response> => {
    try {
      return await handler(request, ...args);
    } catch (error) {
      if (error instanceof HttpError) {
        // 403 and 409 write their own row where they are thrown (`deny`), so only 400 and 404 are logged here.
        if (error.status === 400 || error.status === 404) await auditRefusal(request, error.status, error.message);
        return json({ error: error.message }, error.status);
      }
      // Class 22 is "data exception": a value Postgres cannot store, such as a NUL byte or the year 0000.
      if (pgErrorCode(error)?.startsWith("22")) {
        await auditRefusal(request, 400, "Invalid input");
        return json({ error: "Invalid input" }, 400);
      }
      console.error(error);
      return json({ error: "Internal server error" }, 500);
    }
  };
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  throw new HttpError(400, [issue.path.join("."), issue.message].filter(Boolean).join(": "));
}

export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const body: unknown = await request.json().catch(() => {
    throw new HttpError(400, "Body must be valid JSON");
  });
  return parse(schema, body);
}

export const readQuery = <T>(request: Request, schema: z.ZodType<T>): T =>
  parse(schema, Object.fromEntries(new URL(request.url).searchParams));

/** Paging for our own lists (rule 35). The total goes in a header so required answer shapes stay untouched. */
export const pageQuery = {
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).default(0),
};

export const totalHeader = (total: number) => ({ "X-Total-Count": String(total) });

/**
 * F20: `includeCounts=1` on our own filtered lists (credentials, cancellations, audit log, emails) adds `counts` to the answer: the
 * number of rows for "all" and for each value of the list's filter, with the same search, scope and dates. Left out, the answer is
 * unchanged. One request replaces one `limit=1` request per filter value.
 */
export const includeCountsQuery = {
  includeCounts: z
    .enum(["0", "1", "true", "false", ""])
    .optional()
    .transform((value) => value === "1" || value === "true"),
};

/** The longest `q` we accept. Anything longer is a 400, so a search never becomes a large query. */
export const MAX_SEARCH_LENGTH = 100;

/** `q` for our own lists: trimmed, at most 100 characters. Empty means "no search". */
export const searchQuery = { q: z.string().trim().max(MAX_SEARCH_LENGTH, `must be at most ${MAX_SEARCH_LENGTH} characters`).optional() };

/** One sorted column: `field` ascending, or `-field` descending. */
export type Sort<Field extends string = string> = { field: Field; desc: boolean };

/** `sort=field` or `sort=-field`, limited to the fields a list allows. A bad value is a 400 naming the allowed ones. */
export const sortQuery = <const Field extends string>(fields: readonly Field[]) => ({
  sort: z
    .string()
    .optional()
    .transform((value, ctx): Sort<Field> | undefined => {
      if (!value) return undefined;
      const descending = value.startsWith("-");
      const field = fields.find((allowed) => allowed === (descending ? value.slice(1) : value));
      if (field) return { field, desc: descending };
      ctx.addIssue({ code: "custom", message: `must be one of ${fields.join(", ")}` });
      return z.NEVER;
    }),
});

/** Escapes `\`, `%` and `_`, so a search for "50%" finds "50%" and not "50" followed by anything. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/**
 * The ORDER BY for a list. With no `sort` it is `fallback`, the list's own default order, unchanged. With one, it is the
 * sorted field(s) in the asked direction, then the tie-breaker in the same direction, so two rows
 * that sort the same never swap places between pages.
 */
export function orderFor<Field extends string>(
  sort: Sort<Field> | undefined,
  fields: Record<Field, (AnyColumn | SQL)[]>,
  tieBreaker: (AnyColumn | SQL)[],
  fallback: SQL[],
): SQL[] {
  if (!sort) return fallback;
  const direction = sort.desc ? desc : asc;
  return [...fields[sort.field], ...tieBreaker].map((column) => direction(column));
}
