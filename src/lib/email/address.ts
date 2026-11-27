/**
 * Addresses that can never receive mail (RFC 2606 and RFC 6761): `example.com`, `example.net`, `example.org` and every subdomain of
 * them, and anything under the reserved top-level names `.example`, `.test`, `.invalid` and `.localhost`. The spec's sample users
 * all have one (B8). This rule wins over any sending service: a message to such an address is never handed to one.
 */
const RESERVED_DOMAINS = ["example.com", "example.net", "example.org"];
const RESERVED_TOP_LEVEL = ["example", "test", "invalid", "localhost"];

export function isReservedAddress(address: string): boolean {
  const at = address.lastIndexOf("@");
  if (at < 1) return false;
  // A trailing dot is the same name (`example.com.`).
  const host = address.slice(at + 1).trim().toLowerCase().replace(/\.$/, "");
  if (host === "") return false;
  if (RESERVED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`))) return true;
  return RESERVED_TOP_LEVEL.some((name) => host === name || host.endsWith(`.${name}`));
}
