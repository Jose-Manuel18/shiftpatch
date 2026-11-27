import { sql } from "drizzle-orm";
import { hashPassword } from "@/lib/password";
import type { Db } from "./client";
import { credentials, shifts, users } from "./schema";

// The sample password published in docs/ShiftPatch-Technical-Spec.md. Stored hashed (AGENTS.md rule 34).
const SAMPLE_PASSWORD = "Trial2026!";

const SEED_USERS = [
  { id: "agency-a", name: "Sunrise Health Staffing", email: "admin@sunrisehealth.example", role: "agency" },
  { id: "agency-b", name: "Metro Care Partners", email: "admin@metrocare.example", role: "agency" },
  { id: "nurse-1", name: "Maria Lopez", email: "maria.lopez@example.com", role: "nurse" },
  { id: "nurse-2", name: "James Cook", email: "james.cook@example.com", role: "nurse" },
  { id: "admin-1", name: "Alex Kim", email: "alex.kim@example.com", role: "admin" },
] as const;

const SEED_CREDENTIALS = [
  { id: "cred-1", nurseId: "nurse-1", expiresOn: "2027-01-01", status: "approved" },
  { id: "cred-2", nurseId: "nurse-2", expiresOn: "2026-06-01", status: "approved" },
] as const;

const SEED_SHIFTS = [
  { id: "shift-1", agencyId: "agency-a", role: "RN", date: "2026-10-02", startTime: "19:00", endTime: "07:00", status: "open", claimedBy: null },
  { id: "shift-2", agencyId: "agency-a", role: "LPN", date: "2026-10-03", startTime: "07:00", endTime: "19:00", status: "filled", claimedBy: "nurse-1" },
  { id: "shift-3", agencyId: "agency-b", role: "RN", date: "2026-10-04", startTime: "19:00", endTime: "07:00", status: "open", claimedBy: null },
] as const;

// One hash per user, each with its own salt, so the five rows never share a hash. Made once per process and
// reused by every later seed: a hash costs about 100 ms, and the tests seed before every test.
let seedHashes: Promise<string[]> | undefined;
const hashesForSeedUsers = () => (seedHashes ??= Promise.all(SEED_USERS.map(() => hashPassword(SAMPLE_PASSWORD))));

/** Wipes every table and loads exactly the spec's sample data (AGENTS.md rule 3). Safe to run again. */
export async function seed(db: Pick<Db, "transaction">): Promise<void> {
  const passwordHashes = await hashesForSeedUsers();
  await db.transaction(async (tx) => {
    await tx.execute(sql`truncate table email_log, audit_log, login_attempts, cancellations, credentials, shifts, users restart identity cascade`);
    await tx.insert(users).values(SEED_USERS.map((user, i) => ({ ...user, passwordHash: passwordHashes[i] })));
    await tx.insert(credentials).values([...SEED_CREDENTIALS]);
    await tx.insert(shifts).values([...SEED_SHIFTS]);
    await tx.execute(
      sql`select setval('shift_id_seq', ${SEED_SHIFTS.length}), setval('credential_id_seq', ${SEED_CREDENTIALS.length})`,
    );
  });
}
