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
