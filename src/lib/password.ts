import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// scrypt at a cost OWASP's Password Storage Cheat Sheet lists as its minimum: N=2^17, r=8, p=1, or an equal
// trade-off. We use the equal trade-off N=2^14, r=8, p=5: the same work for someone guessing passwords, with
// 16 MiB of memory per hash instead of 128 MiB, so several logins at once fit in one serverless function.
export const SCRYPT_COST = { N: 2 ** 14, r: 8, p: 5 } as const;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

// Hashes written before B16 carry no cost: they used Node's default (N=2^14, r=8, p=1). They still verify, so
// logins keep working until `pnpm db:seed` rewrites them at the new cost.
const LEGACY_COST = { N: 2 ** 14, r: 8, p: 1 } as const;

function derive(password: string, salt: Buffer, keyLength: number, cost: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, keyLength, cost, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

/** `scrypt$N=16384,r=8,p=5$<salt hex>$<key hex>`. A new random salt every call, so equal passwords never share a hash. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, KEY_LENGTH, SCRYPT_COST);
  const { N, r, p } = SCRYPT_COST;
  return `scrypt$N=${N},r=${r},p=${p}$${salt.toString("hex")}$${key.toString("hex")}`;
}

/** The cost a stored hash was made with, or null when the text is not one of our hashes. */
function parseCost(text: string): ScryptOptions | null {
  const match = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(text);
  if (!match) return null;
  const [N, r, p] = match.slice(1).map(Number);
  // Only costs at least as strong as the legacy one, so a tampered row cannot make a check cheap.
  if (N < LEGACY_COST.N || (N & (N - 1)) !== 0 || r < 8 || p < 1 || p > 16) return null;
  return { N, r, p };
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  const [scheme, costText, saltHex, keyHex] = parts.length === 3 ? [parts[0], null, parts[1], parts[2]] : parts;
  if (scheme !== "scrypt" || parts.length < 3 || parts.length > 4 || !saltHex || !keyHex) return false;
  const cost = costText === null ? LEGACY_COST : parseCost(costText);
  if (!cost) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await derive(password, Buffer.from(saltHex, "hex"), expected.length, cost);
  return timingSafeEqual(actual, expected);
}
