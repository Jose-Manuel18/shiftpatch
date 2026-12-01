// Content-Security-Policy (task I5). Two policies, built here and set by `src/proxy.ts` on every answer that is not a static file.
// README, "Security headers", says why each part is there.

/** A fresh, unguessable value for one request: 16 random bytes, base64. */
export function makeNonce(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
}

// Next's own 404 page (an address that is not a page) has one inline `<style>` that React renders with no nonce. Its hash is allowed, and
// only its hash, so that page keeps its look. It is the SHA-256 of that exact text in Next 16.4.6 (`next/dist/client/components/
// http-access-fallback/error-fallback`). If a Next upgrade changes the text, `e2e/csp.e2e.ts` fails on the 404 page: take the new
// hash from the console line, or give the app its own `not-found.tsx` and drop this.
const NEXT_404_STYLE_HASH = "'sha256-Z5XTK23DFuEMs0PwnyZDO9SWxemQ5HxcpVaBNuUJyWY='";

/**
 * The policy for pages (and the 404 page). `development` is `next dev`: its overlay and hot reload need `'unsafe-eval'` and inline
 * styles that carry no nonce. A production build never gets either.
 */
export function pagePolicy(nonce: string, development: boolean): string {
  const directives = [
    "default-src 'self'",
    // Scripts run only if they carry this request's nonce, or were added by one that does (`strict-dynamic`). Next puts the nonce on
    // its own inline scripts by reading it from this same header. No `'unsafe-inline'`: a script injected into the HTML would not run.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    // Style elements and sheets: ours, with the nonce, or Next's 404 style by its hash. In development Next adds style tags with no nonce, and a nonce would turn
    // `'unsafe-inline'` off, so development has the one and production the other.
    development ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}' ${NEXT_404_STYLE_HASH}`,
    // Pages use `style="..."` attributes (skeleton widths, one hidden spacer). Attributes cannot run script, so they alone are allowed
    // inline. The style element rule above stays strict.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    // The admin's credential preview (task F22) shows a PDF in a frame from a `blob:` address the page made itself from the file it
    // fetched. Nothing else may be framed: no other page, not even our own.
    "frame-src blob:",
    "font-src 'self'",
    // The browser talks only to this app. PostHog is reached through our own `/ingest` route, never directly.
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ];
  return directives.join("; ");
}

/**
 * The policy for API answers (JSON, CSV, credential files) and `/ingest`: they are never shown as a page, so nothing may load, run or
 * frame. The credential file is sent as a download (`Content-Disposition: attachment`), so it needs nothing more: the admin's preview
 * shows it from a `blob:` copy under the page's policy, never from this address.
 */
export const API_POLICY = "default-src 'none'; frame-ancestors 'none'";

/** Which policy an address gets. */
export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/") || pathname === "/ingest" || pathname.startsWith("/ingest/");
}
