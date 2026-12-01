// The one API client every screen uses. It sends the session cookie, speaks JSON, turns every failure into an `ApiError`
// carrying the server's exact `{ "error": "..." }` text, and sends a 401 back to sign-in. The browser never holds the token.

/** Shown when no answer came at all. DESIGN.md "States of every action". */
export const NETWORK_MESSAGE = "Could not reach the server. Check the list before trying again.";

export class ApiError extends Error {
  constructor(
    /** The HTTP status, or 0 when the server could not be reached. */
    readonly status: number,
    /** The server's own `error` text, unchanged. */
    message: string,
    /** Seconds from the `Retry-After` header (a 429), if there was one. */
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type Query = Record<string, string | number | boolean | null | undefined>;

export type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** A plain object is sent as JSON. `FormData` is sent as it is (the credential upload). */
  body?: unknown;
  query?: Query;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /**
   * What a 401 means here. By default it ends the session (the handler sends the person back to sign-in). Login and the
   * session check pass "ignore": a 401 there is an answer, not a lost session.
   */
  on401?: "handle" | "ignore";
  /** Replaces `NETWORK_MESSAGE`, for a screen where "check the list" makes no sense. */
  networkMessage?: string;
};

export type ApiResult<T> = {
  data: T;
  /** `X-Total-Count`, on our own lists. */
  total: number | undefined;
  status: number;
  /** F20: the answer's headers, for the few that carry more than the total (`X-Total-Hours`). */
  headers?: Headers;
};

/** `/api/x` plus the query string. Empty values are left out, so a cleared search is not sent as `q=`. */
export function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type ApiClientOptions = {
  fetch?: FetchLike;
  onUnauthorized?: (error: ApiError) => void;
};

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

/** The error text out of an answer's body, if the body is `{ "error": "..." }`. */
function errorText(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || !("error" in body)) return undefined;
  const { error } = body;
  return typeof error === "string" && error !== "" ? error : undefined;
}

export function createApiClient(options: ApiClientOptions = {}) {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  let onUnauthorized = options.onUnauthorized;

  async function call<T = unknown>(path: string, request: RequestOptions = {}): Promise<ApiResult<T>> {
    const { method = "GET", body, query, headers = {}, signal, on401 = "handle", networkMessage = NETWORK_MESSAGE } = request;
    const init: RequestInit = {
      method,
      credentials: "same-origin",
      cache: "no-store",
      signal,
      headers: { Accept: "application/json", ...headers },
    };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) {
      init.body = JSON.stringify(body);
      (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    }

    let response: Response;
    try {
      response = await doFetch(buildUrl(path, query), init);
    } catch (error) {
      if (isAbort(error)) throw error;
      throw new ApiError(0, networkMessage);
    }

    const text = await response.text().catch(() => "");
    let parsed: unknown;
    let readable = true;
    if (text !== "") {
      try {
        parsed = JSON.parse(text);
      } catch {
        readable = false;
      }
    }

    if (!response.ok) {
      const retryAfter = Number(response.headers.get("Retry-After"));
      const error = new ApiError(
        response.status,
        errorText(parsed) ?? `The server answered with an error (${response.status}).`,
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
      );
      if (response.status === 401 && on401 === "handle") onUnauthorized?.(error);
      throw error;
    }
    if (!readable) throw new ApiError(response.status, "The server's answer could not be read.");

    const total = Number(response.headers.get("X-Total-Count"));
    return {
      data: parsed as T,
      total: response.headers.has("X-Total-Count") && Number.isFinite(total) ? total : undefined,
      status: response.status,
      headers: response.headers,
    };
  }

  return {
    call,
    get: <T = unknown>(path: string, query?: Query, rest: Omit<RequestOptions, "method" | "query"> = {}) =>
      call<T>(path, { ...rest, query }),
    post: <T = unknown>(path: string, body?: unknown, rest: Omit<RequestOptions, "method" | "body"> = {}) =>
      call<T>(path, { ...rest, method: "POST", body }),
    put: <T = unknown>(path: string, body?: unknown, rest: Omit<RequestOptions, "method" | "body"> = {}) =>
      call<T>(path, { ...rest, method: "PUT", body }),
    delete: <T = unknown>(path: string, rest: Omit<RequestOptions, "method" | "body"> = {}) => call<T>(path, { ...rest, method: "DELETE" }),
    /** One handler for the whole app: what to do when the server says the session is gone. */
    setUnauthorizedHandler(handler: ((error: ApiError) => void) | undefined) {
      onUnauthorized = handler;
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** The client the screens use. */
export const api = createApiClient();
