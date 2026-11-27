import { scryptSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { SCRYPT_COST, hashPassword, verifyPassword } from "@/lib/password";

const SAMPLE_PASSWORD = "Trial2026!";

describe("password hashing (B16)", () => {
  it("uses N=2^14, r=8, p=5: OWASP lists it as equal to its minimum, N=2^17, r=8, p=1", async () => {
    expect(SCRYPT_COST).toEqual({ N: 16384, r: 8, p: 5 });
    expect(await hashPassword(SAMPLE_PASSWORD)).toMatch(/^scrypt\$N=16384,r=8,p=5\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  });

  it("never stores the password itself", async () => {
    expect(await hashPassword(SAMPLE_PASSWORD)).not.toContain(SAMPLE_PASSWORD);
  });

  it("gives the same password a different salt and hash every time", async () => {
    const [first, second] = await Promise.all([hashPassword(SAMPLE_PASSWORD), hashPassword(SAMPLE_PASSWORD)]);
    expect(first.split("$")[2]).not.toBe(second.split("$")[2]);
    expect(first).not.toBe(second);
  });

  it("accepts the right password and refuses a wrong one", async () => {
    const stored = await hashPassword(SAMPLE_PASSWORD);
    expect(await verifyPassword(SAMPLE_PASSWORD, stored)).toBe(true);
    expect(await verifyPassword("Trial2026?", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  it("still accepts a hash written before B16 (no cost in the text, Node's default cost)", async () => {
    const salt = Buffer.alloc(16, 7);
    const legacy = `scrypt$${salt.toString("hex")}$${scryptSync(SAMPLE_PASSWORD, salt, 64).toString("hex")}`;
    expect(await verifyPassword(SAMPLE_PASSWORD, legacy)).toBe(true);
    expect(await verifyPassword("wrong", legacy)).toBe(false);
  });

  it("refuses a stored hash it does not understand, or one with a cost weaker than the legacy one", async () => {
    const stored = await hashPassword(SAMPLE_PASSWORD);
    const [, , salt, key] = stored.split("$");
    for (const bad of [
      "",
      "plain-text",
      `bcrypt$${salt}$${key}`,
      `scrypt$N=1024,r=8,p=1$${salt}$${key}`,
      `scrypt$N=16383,r=8,p=5$${salt}$${key}`,
      `scrypt$N=16384,r=1,p=5$${salt}$${key}`,
      `scrypt$N=16384,r=8,p=0$${salt}$${key}`,
      `scrypt$cost$${salt}$${key}`,
      `scrypt$N=16384,r=8,p=5$${salt}$${key}$extra`,
    ]) {
      expect(await verifyPassword(SAMPLE_PASSWORD, bad), bad).toBe(false);
    }
  });

  it("seeds every user with their own salt, at the new cost, and the spec's password still works", async () => {
    const rows = await db.select({ id: users.id, hash: users.passwordHash }).from(users);
    expect(rows).toHaveLength(5);
    expect(new Set(rows.map((row) => row.hash.split("$")[2])).size).toBe(5);
    for (const row of rows) {
      expect(row.hash, row.id).toMatch(/^scrypt\$N=16384,r=8,p=5\$/);
      expect(await verifyPassword(SAMPLE_PASSWORD, row.hash), row.id).toBe(true);
    }
  });
});
