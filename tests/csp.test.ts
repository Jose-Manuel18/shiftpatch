import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API_POLICY, isApiPath, makeNonce, pagePolicy } from "@/lib/csp";
import { config, proxy } from "@/proxy";

// Task I5: the Content-Security-Policy. See README, "Security headers".

const directive = (policy: string, name: string) =>
  policy
    .split("; ")
    .find((part) => part === name || part.startsWith(`${name} `))
    ?.slice(name.length)
    .trim();

describe("pagePolicy", () => {
  const production = pagePolicy("abc123", false);

  it("starts from default-src 'self' and carries the nonce on scripts, with strict-dynamic", () => {
    expect(directive(production, "default-src")).toBe("'self'");
    expect(directive(production, "script-src")).toBe("'self' 'nonce-abc123' 'strict-dynamic'");
  });

  it("has the locked-down directives the brief asks for", () => {
    expect(directive(production, "img-src")).toBe("'self' data: blob:");
    // Only the credential preview's own blob copy may be framed (task F22): no page, not even ours.
    expect(directive(production, "frame-src")).toBe("blob:");
    expect(directive(production, "font-src")).toBe("'self'");
    expect(directive(production, "connect-src")).toBe("'self'");
    expect(directive(production, "object-src")).toBe("'none'");
    expect(directive(production, "base-uri")).toBe("'none'");
    expect(directive(production, "form-action")).toBe("'self'");
    expect(directive(production, "frame-ancestors")).toBe("'none'");
    expect(production.split("; ")).toContain("upgrade-insecure-requests");
  });

  it("allows inline styles only as attributes, and style elements only with the nonce", () => {
    expect(directive(production, "style-src")).toBe("'self' 'nonce-abc123' 'sha256-Z5XTK23DFuEMs0PwnyZDO9SWxemQ5HxcpVaBNuUJyWY='");
    expect(directive(production, "style-src-attr")).toBe("'unsafe-inline'");
    expect(directive(production, "style-src-elem")).toBeUndefined();
  });

  it("never allows eval or inline scripts in production, and names no outside host", () => {
    expect(production).not.toContain("unsafe-eval");
    expect(directive(production, "script-src")).not.toContain("unsafe-inline");
    expect(production).not.toMatch(/https?:|\*/);
  });

  it("allows eval and un-nonced styles in development only, and says so", () => {
    const development = pagePolicy("abc123", true);
    expect(directive(development, "script-src")).toBe("'self' 'nonce-abc123' 'strict-dynamic' 'unsafe-eval'");
    expect(directive(development, "style-src")).toBe("'self' 'unsafe-inline'");
    // The rest is the same, so development does not hide a violation that production would show.
    const rest = (policy: string) => policy.split("; ").filter((part) => !part.startsWith("script-src") && !part.startsWith("style-src "));
    expect(rest(development)).toEqual(rest(production));
  });
});

describe("makeNonce", () => {
  it("is base64 of 16 random bytes and different every time", () => {
    const nonces = new Set(Array.from({ length: 200 }, makeNonce));
    expect(nonces.size).toBe(200);
    for (const nonce of nonces) {
      expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
      expect(Buffer.from(nonce, "base64")).toHaveLength(16);
    }
  });
});

describe("API policy", () => {
  it("lets nothing load and nothing frame", () => {
    expect(API_POLICY).toBe("default-src 'none'; frame-ancestors 'none'");
  });

  it("covers /api and /ingest and nothing else", () => {
    for (const path of ["/api", "/api/shifts", "/api/credentials/c1/file", "/ingest", "/ingest/e/"]) expect(isApiPath(path), path).toBe(true);
    for (const path of ["/", "/nurse", "/admin", "/shifts/shift-1", "/apiary", "/ingestion", "/nurses/nurse-1"]) expect(isApiPath(path), path).toBe(false);
  });
});

describe("proxy", () => {
  afterEach(() => vi.unstubAllEnvs());

  const request = (path: string) => new NextRequest(`http://localhost${path}`);
  const nonceOf = (policy: string | null) => /'nonce-([^']+)'/.exec(policy ?? "")?.[1];

  it("gives a page a policy with a fresh nonce every time, and hands the same policy to Next on the request", () => {
    vi.stubEnv("NODE_ENV", "production");
    const first = proxy(request("/nurse"));
    const second = proxy(request("/nurse"));
    const policy = first.headers.get("Content-Security-Policy");
    expect(policy).toMatch(/^default-src 'self'; script-src 'self' 'nonce-/);
    expect(nonceOf(policy)).toBeTruthy();
    expect(nonceOf(policy)).not.toBe(nonceOf(second.headers.get("Content-Security-Policy")));
    // Next reads the nonce from the request's copy of the header, which the proxy passes on as `x-middleware-request-*`.
    expect(first.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
    expect(first.headers.get("x-middleware-override-headers")).toContain("content-security-policy");
  });

  it("has no unsafe-eval in production and has it in development", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(proxy(request("/")).headers.get("Content-Security-Policy")).not.toContain("unsafe-eval");
    vi.stubEnv("NODE_ENV", "development");
    expect(proxy(request("/")).headers.get("Content-Security-Policy")).toContain("'unsafe-eval'");
  });

  it("gives API and ingest answers the locked-down policy, with no nonce", () => {
    for (const path of ["/api/shifts", "/api/credentials/c1/file", "/api/audit-log/export", "/ingest/e/"]) {
      const response = proxy(request(path));
      expect(response.headers.get("Content-Security-Policy"), path).toBe(API_POLICY);
      expect(response.headers.get("x-middleware-request-content-security-policy"), path).toBeNull();
    }
  });

  it("skips only the build's static files", () => {
    const [matcher] = config.matcher;
    const pattern = new RegExp(`^${matcher}$`);
    for (const path of ["/", "/nurse", "/api/me", "/ingest/e/", "/unknown", "/_next/data/x.json"]) expect(pattern.test(path), path).toBe(true);
    for (const path of ["/_next/static/chunks/a.js", "/_next/image", "/favicon.ico"]) expect(pattern.test(path), path).toBe(false);
  });
});
