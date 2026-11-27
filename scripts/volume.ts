// The volume data for `pnpm db:volume` (task F7): the spec's seed, then bulk rows on top of it, all in a few set-based
// statements (`generate_series`), never one insert per row. Pure SQL, so a test can load a small size on PGlite and
// check that every database rule holds, and the CLI loads the full size on a real Postgres.
//
// The data is deterministic: the same size gives the same rows. Everything it adds is named `vol-...`, so it is easy to
// tell from the seed. The seed users (`agency-a`, `agency-b`, `nurse-1`, `nurse-2`, `admin-1`) keep their ids and
// password, and get most of the weight, so the screens they sign in to are the heavy ones:
//   - agency-a and agency-b own 10% of the shifts each, the other agencies share the rest.
//   - nurse-1 holds many shifts over the three years (some touching: a night shift ending 07:00, then a day shift
//     starting 07:00), nurse-2 a smaller number.
import { sql } from "drizzle-orm";
import { hashPassword } from "@/lib/password";
import { seed } from "@/db/seed";
import type { Db } from "@/db/client";

export type VolumeSize = {
  agencies: number;
  nurses: number;
  shifts: number;
  /** Filled shifts nurse-1 and nurse-2 hold, on top of what the seed gives them. */
  nurse1Shifts: number;
  nurse2Shifts: number;
  auditRows: number;
  /** Rows of the email log (B8). Leave out for none. */
  emailRows?: number;
};

export const FULL_SIZE: VolumeSize = {
  agencies: 20,
  nurses: 10_000,
  shifts: 50_000,
  nurse1Shifts: 360,
  nurse2Shifts: 120,
  auditRows: 100_000,
  emailRows: 50_000,
};

// Of every 100 shifts (spread by a permutation, so the kinds are mixed in id order, not in blocks):
//   55 filled, 35 open and never cancelled, 8 open again after a cancel ("reopened"), 2 filled again after a cancel.
// So at 50,000 shifts: 5,000 cancellations, 28,500 filled shifts.
const KIND = { filled: 55, open: 90, reopened: 98 } as const;

const FIRST_NAMES = ["Maria", "James", "Aisha", "Wei", "Carlos", "Priya", "Olga", "Tomas", "Fatima", "Liam", "Sofia", "Kwame", "Hana", "Diego", "Nora", "Ivan", "Lucia", "Omar", "Grace", "Mateo"];
const LAST_NAMES = ["Lopez", "Cook", "Nguyen", "Patel", "Okafor", "Silva", "Kowalski", "Haddad", "Tanaka", "Murphy", "Rossi", "Mensah", "Larsen", "Costa", "Reyes", "Singh", "Duarte", "Walker", "Ibrahim", "Moreau", "Brooks", "Vega", "Chen", "Fischer", "Novak"];

const int = (value: number) => {
  if (!Number.isInteger(value) || value < 0) throw new Error(`Volume size must be a whole number, got ${value}`);
  return sql.raw(String(value));
};

/** A repeatable pseudo-random number from a row number and a salt (an unsigned 32-bit value). */
const hash = (row: string, salt: string) => `(('x' || substr(md5(${row}::text || '${salt}'), 1, 8))::bit(32)::bigint)`;

const sqlList = (values: string[]) => `array[${values.map((value) => `'${value}'`).join(", ")}]`;

/**
 * Wipes the database, loads the spec's seed, then adds the volume. Runs in one transaction, so a failed run leaves the
 * database as it was. Does not `vacuum`: that cannot run inside a transaction, so the caller does it.
 */
export async function loadVolume(db: Pick<Db, "transaction">, size: VolumeSize = FULL_SIZE): Promise<void> {
  const passwordHash = await hashPassword("Trial2026!");
  const heavy = size.nurse1Shifts + size.nurse2Shifts;
  if (size.nurses < 1 || size.agencies < 1) throw new Error("The volume needs at least one nurse and one agency");

  await seed(db);
  await db.transaction(async (tx) => {
    const N = int(size.nurses);
    const A = int(size.agencies);
    const S = int(size.shifts);
    const H1 = int(size.nurse1Shifts);
    const HV = int(heavy);

    // The volume users all share the sample password, so any of them can sign in while testing a screen.
    await tx.execute(sql`insert into users (id, email, name, role, password_hash)
      select 'vol-agency-' || i, 'agency' || i || '@volume.example', 'Volume Agency ' || i || ' Staffing', 'agency', ${passwordHash}
      from generate_series(1, ${A}) i`);
    await tx.execute(sql.raw(`insert into users (id, email, name, role, password_hash)
      select 'vol-nurse-' || i, 'nurse' || i || '@volume.example',
        (${sqlList(FIRST_NAMES)})[${hash("i", "first")} % ${FIRST_NAMES.length} + 1] || ' ' || (${sqlList(LAST_NAMES)})[${hash("i", "last")} % ${LAST_NAMES.length} + 1],
        'nurse', '${passwordHash}'
      from generate_series(1, ${size.nurses}) i`));

    // The plan of every shift, in creation order. `k` numbers the filled ones, which decides who holds them and when.
    //   nurse-1 and nurse-2 first: a pair every 6 days (night shift on day d, ending 07:00 on d+1, then the day shift
    //   starting 07:00 on d+1: they touch), from 2024-06-01. The other nurses: their shifts are a year apart, so no two
    //   of one nurse's shifts can overlap, whatever the times are. The database rule (rule 24) would refuse otherwise.
    //   Open shifts and the reopened ones are dated anywhere in the three years from 2024-06-01 (past and future).
    await tx.execute(sql`create temp table vol_plan on commit drop as
      with base as (
        select r,
          case when (r * 37) % 100 < ${sql.raw(String(KIND.filled))} then 'F'
               when (r * 37) % 100 < ${sql.raw(String(KIND.open))} then 'O'
               when (r * 37) % 100 < ${sql.raw(String(KIND.reopened))} then 'R'
               else 'C' end as kind,
          ${sql.raw(hash("r", "agency"))} % 1000 as h_agency,
          ${sql.raw(hash("r", "role"))} % 5 as h_role,
          ${sql.raw(hash("r", "time"))} % 100 as h_time,
          ${sql.raw(hash("r", "date"))} % 1095 as h_date,
          ${sql.raw(hash("r", "who"))} as h_who,
          ${sql.raw(hash("r", "cancel"))} as h_cancel
        from generate_series(1, ${S}) r
      ), numbered as (
        -- Numbered among the filled ones only: the window runs over every row, so it partitions by filled-or-not first.
        select base.*, case when kind in ('F', 'C') then row_number() over (partition by kind in ('F', 'C') order by r) - 1 end as k from base
      ), placed as (
        select numbered.*,
          case when k is null then null
               when k < ${H1} then 'nurse-1'
               when k < ${HV} then 'nurse-2'
               else 'vol-nurse-' || ((k - ${HV}) % ${N} + 1) end as holder,
          case when k is null then date '2024-06-01' + h_date::int
               when k < ${H1} then date '2024-06-01' + ((k / 2) * 6 + k % 2)::int
               when k < ${HV} then date '2024-06-01' + (3 + ((k - ${H1}) / 2) * 6 + (k - ${H1}) % 2)::int
               else date '2024-06-01' + (((k - ${HV}) / ${N}) * 365 + ((k - ${HV}) % ${N}) % 365)::int end as day,
          case when k < ${HV} then (k - case when k < ${H1} then 0 else ${H1} end) % 2 end as pair_position
        from numbered
      )
      select r, kind, k, holder,
        'shift-' || (3 + r) as id,
        case when h_agency < 100 then 'agency-a' when h_agency < 200 then 'agency-b' else 'vol-agency-' || (h_agency % ${A} + 1) end as agency_id,
        (array['RN', 'LPN', 'CNA', 'NP', 'PCT'])[h_role + 1] as role,
        day,
        case when pair_position = 0 then time '19:00' when pair_position = 1 then time '07:00'
             when h_time < 45 then time '07:00' when h_time < 65 then time '19:00' when h_time < 80 then time '07:00'
             when h_time < 95 then time '15:00' when h_time < 99 then time '11:00' else time '08:00' end as start_time,
        case when pair_position = 0 then time '07:00' when pair_position = 1 then time '19:00'
             when h_time < 45 then time '19:00' when h_time < 65 then time '07:00' when h_time < 80 then time '15:00'
             when h_time < 95 then time '23:00' when h_time < 99 then time '23:00' else time '08:00' end as end_time,
        timestamptz '2024-05-01 00:00:00+00' + r * interval '17 minutes' as created_at,
        h_who, h_cancel
      from placed`);

    await tx.execute(sql`insert into shifts (id, agency_id, role, date, start_time, end_time, status, claimed_by, created_at)
      select id, agency_id, role, day, start_time, end_time,
        (case when holder is not null then 'filled' else 'open' end)::shift_status, holder, created_at
      from vol_plan order by r`);
    await tx.execute(sql`select setval('shift_id_seq', ${S} + 3)`);

    // A cancellation names the nurse who held the shift, the agency that owns it, and who pressed cancel (rule 29: that
    // nurse, the agency or the admin). A reopened shift is open now. A "C" shift was claimed again by someone else.
    await tx.execute(sql.raw(`insert into cancellations (shift_id, reason, previous_nurse_id, agency_id, cancelled_by, created_at)
      select id,
        (case when h_cancel % 5 < 3 then 'advance' else 'no-show' end)::cancel_reason,
        previous, agency_id,
        case h_cancel % 3 when 0 then previous when 1 then agency_id else 'admin-1' end,
        created_at + (1 + h_cancel % 30) * interval '1 day'
      from (select p.*, case when kind = 'C' and k < ${heavy} then 'vol-nurse-1'
                             when kind = 'C' then 'vol-nurse-' || ((k - ${heavy} + 1) % ${size.nurses} + 1)
                             else 'vol-nurse-' || (h_who % ${size.nurses} + 1) end as previous from vol_plan p) c
      where kind in ('R', 'C') order by r`));

    // One credential per nurse: 65% approved, 15% rejected, 20% pending. Most nurses with a reviewed one get a newer pending
    // one for the admin's inbox about one time in four. Expiry dates fall between 2025 and 2028, so some are expired today.
    await tx.execute(sql.raw(`insert into credentials (id, nurse_id, expires_on, status, file_name, file_type, file_data, created_at, reviewed_by, reviewed_at)
      select 'cred-' || (2 + row_number() over (order by created_at, nurse)), nurse, expires_on, status::credential_status,
        'license-' || nurse || '.pdf', 'application/pdf', decode('255044462d312e300a', 'hex'), created_at,
        case when status <> 'pending' then 'admin-1' end, case when status <> 'pending' then created_at + interval '1 day' end
      from (
        select 'vol-nurse-' || i as nurse, i,
          date '2025-01-01' + (${hash("i", "exp")} % 1100)::int as expires_on,
          case when ${hash("i", "status")} % 100 < 65 then 'approved' when ${hash("i", "status")} % 100 < 80 then 'rejected' else 'pending' end as status,
          timestamptz '2024-06-01 00:00:00+00' + (${hash("i", "created")} % 900) * interval '1 day' + i * interval '1 second' as created_at
        from generate_series(1, ${size.nurses}) i
        union all
        select 'vol-nurse-' || i, i, date '2026-06-01' + (${hash("i", "exp2")} % 900)::int, 'pending',
          timestamptz '2026-10-01 00:00:00+00' + (${hash("i", "created2")} % 55) * interval '1 day' + i * interval '1 second'
        from generate_series(1, ${size.nurses}) i
        where ${hash("i", "status")} % 100 < 80 and ${hash("i", "second")} % 4 = 0
      ) c`));
    // The ids run cred-1, cred-2 (the seed), then cred-3 and up, so the count is the last number.
    await tx.execute(sql`select setval('credential_id_seq', (select count(*) from credentials))`);

    // The audit log: every kind of row the app writes (rule 33), from 2024-06-01 up to the present.
    await tx.execute(sql.raw(`insert into audit_log (created_at, actor_id, action, outcome, target, detail)
      select timestamptz '2024-06-01 00:00:00+00' + i * interval '13 minutes',
        case kind
          when 0 then nurse when 1 then agency when 2 then nurse when 3 then nurse when 4 then 'admin-1' when 5 then nurse
          when 6 then (array[nurse, agency, 'admin-1', 'nurse-1', 'agency-a'])[h % 5 + 1]
          when 7 then nurse when 8 then null else nurse end,
        (array['shift.claim', 'shift.post', 'shift.cancel', 'credential.upload', 'credential.review', 'credential.download',
               'auth.login', 'POST /api/shifts/shift-' || (3 + shift) || '/claim', 'auth.login', 'GET /api/shifts/shift-' || (50000 + h % 1000)])[kind + 1],
        case when kind in (7, 8, 9) then 'denied' else 'ok' end,
        case when kind in (0, 2, 7) then 'shift-' || (3 + shift) when kind = 1 then 'shift-' || (3 + shift)
             when kind in (3, 4, 5) then 'cred-' || (3 + h % ${size.nurses}) end,
        case kind when 2 then jsonb_build_object('reason', case when h % 2 = 0 then 'advance' else 'no-show' end, 'previousNurseId', nurse)
                  when 3 then jsonb_build_object('fileType', 'application/pdf')
                  when 4 then jsonb_build_object('decision', case when h % 5 < 4 then 'approved' else 'rejected' end)
                  when 7 then jsonb_build_object('status', 409, 'reason', 'Shift is not open')
                  when 9 then jsonb_build_object('status', 404, 'reason', 'Shift not found') end
      from (
        select i, h, 'vol-nurse-' || (h % ${size.nurses} + 1) as nurse, 'vol-agency-' || (h % ${size.agencies} + 1) as agency,
          h % ${Math.max(size.shifts, 1)} as shift,
          case when h % 20 < 6 then 0 when h % 20 < 9 then 1 when h % 20 < 10 then 2 when h % 20 < 12 then 3 when h % 20 < 13 then 4
               when h % 20 < 14 then 5 when h % 20 < 15 then 6 when h % 20 < 17 then 7 when h % 20 < 18 then 8 else 9 end as kind
        from (select i, ${hash("i", "audit")} as h from generate_series(1, ${size.auditRows}) i) x
      ) a`));

    // The email log (B8): a third of each kind, to a nurse or an agency, mostly held (as the app writes today), a few sent and
    // failed so every status filter has rows. Every volume address is a reserved `.example` one, so the app would hold them all.
    await tx.execute(sql.raw(`insert into email_log (recipient_id, recipient_address, kind, subject, body, shift_id, credential_id, status, reason, created_at)
      select u.id, u.email, e.kind::email_kind, e.subject, 'Hello ' || u.name || E',\n\n' || e.subject || E'\n', e.shift_id, e.credential_id,
        e.status::email_status, e.reason, e.created_at
      from (
        select i, recipient, created_at, h, shift,
          case k when 0 then 'shift-claimed' when 1 then 'shift-cancelled' else 'credential-reviewed' end as kind,
          case k when 0 then 'Shift claimed: shift-' || (3 + shift) when 1 then 'Shift cancelled: shift-' || (3 + shift)
               else 'Your credential was ' || (case when h % 5 < 4 then 'approved' else 'rejected' end) end as subject,
          case when k < 2 then 'shift-' || (3 + shift) end as shift_id,
          case when k = 2 then 'cred-' || (3 + h % ${size.nurses}) end as credential_id,
          case when h % 100 < 90 then 'held' when h % 100 < 97 then 'sent' else 'failed' end as status,
          case when h % 100 < 90 then 'reserved-address' when h % 100 < 97 then null else 'transport-error' end as reason
        from (
          select i, h, h % 3 as k, h % ${Math.max(size.shifts, 1)} as shift,
            case when h % 3 = 2 or (h / 3) % 2 = 0 then 'vol-nurse-' || (h % ${size.nurses} + 1) else 'vol-agency-' || (h % ${size.agencies} + 1) end as recipient,
            timestamptz '2024-06-01 00:00:00+00' + i * interval '5 minutes' as created_at
          from (select i, ${hash("i", "email")} as h from generate_series(1, ${size.emailRows ?? 0}) i) x
        ) y
      ) e join users u on u.id = e.recipient`));
  });
}
