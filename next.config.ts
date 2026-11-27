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
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
};

export default nextConfig;
