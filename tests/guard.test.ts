import { describe, expect, it } from "vitest";
import { migrateTargetError, PRODUCTION_DATABASE_ENDPOINT, seedTargetError, smokeTargetError } from "../scripts/guard";

const production = `postgresql://neondb_owner:pw@${PRODUCTION_DATABASE_ENDPOINT}-pooler.c-15.us-east-1.aws.neon.tech/neondb?sslmode=require`;
const productionDirect = `postgresql://neondb_owner:pw@${PRODUCTION_DATABASE_ENDPOINT}.c-15.us-east-1.aws.neon.tech/neondb?sslmode=require`;
const dev = "postgresql://neondb_owner:pw@ep-dev-example-pooler.c-15.us-east-1.aws.neon.tech/neondb?sslmode=require";
const devDirect = "postgresql://neondb_owner:pw@ep-dev-example.c-15.us-east-1.aws.neon.tech/neondb?sslmode=require";

describe("seed guard", () => {
  it("seeds the dev database", () => {
    expect(seedTargetError([dev, devDirect], [])).toBeNull();
  });

  it("refuses the production database, pooled or direct", () => {
    expect(seedTargetError([production, undefined], [])).toMatch(/production database/);
    expect(seedTargetError([dev, productionDirect], [])).toMatch(/production database/);
  });

  it("seeds production only with --production", () => {
    expect(seedTargetError([production, productionDirect], ["--production"])).toBeNull();
  });

  it("refuses a missing database address", () => {
    expect(seedTargetError([undefined, ""], [])).toMatch(/DATABASE_URL/);
  });

  it("refuses an unknown flag instead of ignoring it", () => {
    expect(seedTargetError([dev], ["--prod"])).toMatch(/Unknown option "--prod"/);
  });
});

describe("migrate guard", () => {
  it("migrates production from a production build, and anything from a local machine", () => {
    expect(migrateTargetError([production, productionDirect], "production")).toBeNull();
    expect(migrateTargetError([production, productionDirect], undefined)).toBeNull();
    expect(migrateTargetError([dev, devDirect], undefined)).toBeNull();
  });

  it("migrates the dev database from a QA (preview) build", () => {
    expect(migrateTargetError([dev, devDirect], "preview")).toBeNull();
  });

  it("refuses the production database from a preview or development build (also used by db:check)", () => {
    expect(migrateTargetError([production, undefined], "preview")).toMatch(/points at the production database/);
    expect(migrateTargetError([dev, productionDirect], "development")).toMatch(/production database/);
  });
});

describe("smoke guard", () => {
  it("runs against a local app", () => {
    expect(smokeTargetError(["http://localhost:3000"])).toEqual({ base: "http://localhost:3000" });
    expect(smokeTargetError(["http://127.0.0.1:3000/"])).toEqual({ base: "http://127.0.0.1:3000" });
  });

  it("refuses the live app and any other remote address", () => {
    expect(smokeTargetError(["https://shiftpatch-vert.vercel.app"])).toMatchObject({ error: expect.stringMatching(/--production/) });
    expect(smokeTargetError(["https://shiftpatch-git-x-josemanuel18s-projects.vercel.app"])).toMatchObject({ error: expect.any(String) });
  });

  it("runs against the live app only with --production, before or after the address", () => {
    expect(smokeTargetError(["https://shiftpatch-vert.vercel.app", "--production"])).toEqual({ base: "https://shiftpatch-vert.vercel.app" });
    expect(smokeTargetError(["--production", "https://shiftpatch-vert.vercel.app/"])).toEqual({ base: "https://shiftpatch-vert.vercel.app" });
  });

  it("asks for an address and refuses unknown flags", () => {
    expect(smokeTargetError([])).toMatchObject({ error: expect.stringMatching(/Usage/) });
    expect(smokeTargetError(["http://localhost:3000", "--prod"])).toMatchObject({ error: expect.stringMatching(/Unknown option "--prod"/) });
    expect(smokeTargetError(["not a url"])).toMatchObject({ error: expect.stringMatching(/Usage/) });
  });
});
