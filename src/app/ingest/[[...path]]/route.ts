import { posthogKey } from "@/lib/analytics/signals";
import { json, methodNotAllowed } from "@/lib/http";
import { MAX_INGEST_BYTES, readUpTo, upstreamFor, upstreamHeaders } from "@/lib/ingest";

// Forwards the browser's PostHog traffic (README, "Analytics"). Outside the spec, and outside `/api`: it needs no sign-in, because
// the sign-in page reports too, and it reads no cookie. It answers nothing of ours and writes no audit row. With analytics off (no
// `NEXT_PUBLIC_POSTHOG_KEY`) the browser sends nothing here, so the whole address is a 404 and forwards nothing (B17).

// Never cached, never prerendered: each call is a live request to PostHog.
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path?: string[] }> };

const notFound = () => json({ error: "Not found" }, 404);

async function forward(request: Request, { params }: Context): Promise<Response> {
  if (!posthogKey()) return notFound();
  const { path = [] } = await params;
  const upstream = upstreamFor(request.method, path, new URL(request.url).searchParams);
  if (!upstream) return notFound();

  let body: Uint8Array<ArrayBuffer> | undefined;
  if (request.method === "POST") {
    const declared = Number(request.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_INGEST_BYTES) return json({ error: "Request too large" }, 413);
    // The declared length can be missing or wrong, so the read itself stops at the limit: an oversized body is never held in memory.
    body = await readUpTo(request.body, MAX_INGEST_BYTES);
    if (!body) return json({ error: "Request too large" }, 413);
  }

  let response: Response;
  try {
    response = await fetch(upstream.url, {
      method: request.method,
      headers: upstreamHeaders(request.headers),
      body,
      // A redirect would send the request somewhere we did not choose.
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return json({ error: "Analytics is not reachable" }, 502);
  }

  // Only the type and, for a script, its caching come back. Never a cookie from PostHog onto our address.
  const headers = new Headers({ "Cache-Control": upstream.kind === "static" ? (response.headers.get("cache-control") ?? "public, max-age=3600") : "no-store" });
  const type = response.headers.get("content-type");
  if (type) headers.set("Content-Type", type);
  return new Response(response.status === 204 || response.status === 304 ? null : response.body, { status: response.status, headers });
}

export { forward as GET, forward as POST };
export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as PUT };
