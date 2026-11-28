import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { PRODUCTION_DATABASE_ENDPOINT, volumeTargetError } from "../scripts/guard";
import { loadVolume } from "../scripts/volume";

// F7: the loader behind `pnpm db:volume`, at a small size on the in-memory Postgres. The full size runs on a real Postgres by hand.
const SIZE = { agencies: 4, nurses: 60, shifts: 2_000, nurse1Shifts: 40, nurse2Shifts: 10, auditRows: 3_000, emailRows: 900 };

const count = async (query: string) =>
  Number(((await db.execute(sql.raw(query))) as unknown as { rows: { n: string }[] }).rows[0].n);

describe("volume loader", () => {
  it("loads every table on top of the spec's seed, and the database rules hold", async () => {
    // The no-overlap rule (rule 24) is a database constraint: a plan that broke it would make this throw.
    await loadVolume(db as never, SIZE);

    expect(await count("select count(*) n from shifts")).toBe(SIZE.shifts + 3);
    expect(await count("select count(*) n from users where role = 'nurse'")).toBe(SIZE.nurses + 2);
    expect(await count("select count(*) n from users where role = 'agency'")).toBe(SIZE.agencies + 2);
    expect(await count("select count(*) n from audit_log")).toBe(SIZE.auditRows);
    // Every status, every kind, each email about a real shift or credential (the foreign keys hold).
    expect(await count("select count(*) n from email_log")).toBe(SIZE.emailRows);
    for (const status of ["held", "sent", "failed"]) expect(await count(`select count(*) n from email_log where status = '${status}'`)).toBeGreaterThan(5);
    for (const kind of ["shift-claimed", "shift-cancelled", "credential-reviewed"]) expect(await count(`select count(*) n from email_log where kind = '${kind}'`)).toBeGreaterThan(100);
    // 10 in every 100 shifts were cancelled once.
    expect(await count("select count(*) n from cancellations")).toBe(SIZE.shifts / 10);
    // Every review state, and a pending upload per nurse at most.
    for (const status of ["pending", "approved", "rejected"]) {
      expect(await count(`select count(*) n from credentials where status = '${status}'`)).toBeGreaterThan(5);
    }
    expect(await count("select count(*) n from (select nurse_id from credentials where status = 'pending' group by 1 having count(*) > 1) x")).toBe(0);
  });

  it("keeps the spec's seed rows and continues its ids", async () => {
    await loadVolume(db as never, SIZE);
    const seeded = (await db.execute(sql`select id, claimed_by from shifts where id in ('shift-1', 'shift-2', 'shift-3') order by id`)) as unknown as {
      rows: { id: string; claimed_by: string | null }[];
    };
    expect(seeded.rows).toEqual([
      { id: "shift-1", claimed_by: null },
      { id: "shift-2", claimed_by: "nurse-1" },
      { id: "shift-3", claimed_by: null },
    ]);
    const next = (await db.execute(sql`select nextval('shift_id_seq') as id`)) as unknown as { rows: { id: string }[] };
    expect(Number(next.rows[0].id)).toBe(SIZE.shifts + 4);
    expect(await count("select count(*) n from users where id in ('agency-a', 'agency-b', 'nurse-1', 'nurse-2', 'admin-1')")).toBe(5);
  });

  it("mixes open, filled, reopened, past, future, night and touching shifts", async () => {
    await loadVolume(db as never, SIZE);
    expect(await count("select count(*) n from shifts where status = 'open'")).toBeGreaterThan(500);
    expect(await count("select count(*) n from shifts where status = 'filled'")).toBeGreaterThan(500);
    // Reopened: open now, with a cancellation.
    expect(await count("select count(*) n from shifts s where status = 'open' and exists (select 1 from cancellations c where c.shift_id = s.id)")).toBeGreaterThan(50);
    expect(await count("select count(*) n from shifts where date < '2026-11-26'")).toBeGreaterThan(500);
    expect(await count("select count(*) n from shifts where date > '2026-11-26'")).toBeGreaterThan(500);
    expect(await count("select count(*) n from shifts where end_time < start_time")).toBeGreaterThan(50);
    // Touching: one nurse's shift ends exactly when another of theirs starts.
    expect(
      await count(`select count(*) n from shifts a join shifts b on a.claimed_by = b.claimed_by and upper(a.during) = lower(b.during) and a.id <> b.id`),
    ).toBeGreaterThan(10);
    // nurse-1 is the heavy nurse.
    expect(await count("select count(*) n from shifts where claimed_by = 'nurse-1'")).toBeGreaterThanOrEqual(SIZE.nurse1Shifts);
  });

  it("is repeatable: the same size gives the same rows", async () => {
    await loadVolume(db as never, SIZE);
    const first = await count("select sum(hashtext(id || date::text || coalesce(claimed_by, ''))) n from shifts");
    await loadVolume(db as never, SIZE);
    expect(await count("select sum(hashtext(id || date::text || coalesce(claimed_by, ''))) n from shifts")).toBe(first);
  });
});

describe("volume guard", () => {
  it("accepts a database on this machine", () => {
    expect(volumeTargetError("postgres://postgres:postgres@127.0.0.1:5432/volume")).toBeNull();
    expect(volumeTargetError("postgres://postgres:postgres@localhost:5432/volume")).toBeNull();
    expect(volumeTargetError("postgres://postgres@[::1]:5432/volume")).toBeNull();
    expect(volumeTargetError("postgres:///volume?host=/var/run/postgresql")).toBeNull();
  });

  it("refuses anything else: Neon dev, production, any other host, a missing address", () => {
    const dev = "postgresql://u:pw@ep-dev-example-pooler.c-15.us-east-1.aws.neon.tech/neondb?sslmode=require";
    const production = `postgresql://u:pw@${PRODUCTION_DATABASE_ENDPOINT}.c-15.us-east-1.aws.neon.tech/neondb?sslmode=require`;
    expect(volumeTargetError(dev)).toMatch(/only a database on this machine/);
    expect(volumeTargetError(production)).toMatch(/production database/);
    expect(volumeTargetError("postgres://u:pw@db.example.com/volume")).toMatch(/only a database on this machine/);
    expect(volumeTargetError("postgres://u:pw@10.0.0.5/volume")).toMatch(/only a database on this machine/);
    expect(volumeTargetError(undefined)).toMatch(/DATABASE_URL is not set/);
    expect(volumeTargetError("not a url")).toMatch(/not a valid address/);
  });

  it("cannot be fooled by a host option or by user info that looks local", () => {
    expect(volumeTargetError("postgres://localhost/volume?host=db.example.com")).toMatch(/not a local socket/);
    expect(volumeTargetError("postgres://localhost:pw@db.example.com/volume")).toMatch(/only a database on this machine/);
    expect(volumeTargetError("postgres:///volume?host=db.example.com")).toMatch(/only a database on this machine/);
    expect(volumeTargetError("postgres://localhost.example.com/volume")).toMatch(/only a database on this machine/);
  });
});
