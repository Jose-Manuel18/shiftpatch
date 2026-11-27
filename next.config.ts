import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // `next dev` would otherwise append its own block to AGENTS.md, which is the project's single source of rules.
  agentRules: false,
  // Tailwind v4 for Turbopack (dev and build): without this loader `@import "tailwindcss"` and `@theme` reach the browser unprocessed.
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } },
  // PostHog's library sends to paths that end in a slash (`/ingest/i/v0/e/`). The default redirect would strip it, and a redirected
  // POST is not delivered. The proxy itself is the route `src/app/ingest` (not a rewrite: see `src/lib/ingest.ts`).
  skipTrailingSlashRedirect: true,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
};

export default nextConfig;
