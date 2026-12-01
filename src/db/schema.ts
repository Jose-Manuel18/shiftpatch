import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  time,
  timestamp,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const userRole = pgEnum("user_role", ["nurse", "agency", "admin"]);
export const shiftStatus = pgEnum("shift_status", ["open", "filled"]);
export const cancelReason = pgEnum("cancel_reason", ["no-show", "advance"]);
export const credentialStatus = pgEnum("credential_status", ["pending", "approved", "rejected"]);
export const emailKind = pgEnum("email_kind", ["shift-claimed", "shift-cancelled", "credential-reviewed"]);
/** `held`: not sent (see `reason`). `sent` and `failed`: a send was tried, after the response (`src/lib/email/send.ts`). */
export const emailStatus = pgEnum("email_status", ["held", "sent", "failed"]);

/** Nurses, agencies and the admin all log in, so they share one table. An agency's `name` is the agency name. */
export const users = pgTable(
  "users",
  {
    id: text().primaryKey(),
    email: text().notNull().unique(),
    name: text().notNull(),
    role: userRole().notNull(),
    passwordHash: text("password_hash").notNull(),
    /**
     * "Don't measure my use" (I7). `true`: opted out. `false`: opted in. `null`: never chose, so the deployment's default decides
     * (`ANALYTICS_REQUIRE_CONSENT`). Never indexed: it is only ever read by user id, with the row.
     */
    analyticsOptOut: boolean("analytics_opt_out"),
  },
  // Trigram indexes (migration 0002) let the search lists (`q`) find part of a name without reading every row.
  (t) => [
    index("users_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
    // F20: the directory's `q` also finds part of an id (any role) or of an email (the admin only), each with its own trigram index.
    index("users_id_trgm_idx").using("gin", t.id.op("gin_trgm_ops")),
    index("users_email_trgm_idx").using("gin", t.email.op("gin_trgm_ops")),
    // F20: the admin's People list pages through 20,000 people by name, all of them or one role, read from an index.
    index("users_name_order_idx").on(t.name, t.id),
    index("users_role_name_order_idx").on(t.role, t.name, t.id),
  ],
);

export const shiftIdSeq = pgSequence("shift_id_seq");
export const credentialIdSeq = pgSequence("credential_id_seq");

/**
 * `date`, `start_time` and `end_time` are facility-local wall-clock values (AGENTS.md rule 5).
 * Migration 0001 adds a generated `during` range and the no-overlap constraint (rule 23).
 */
export const shifts = pgTable(
  "shifts",
  {
    id: text().primaryKey().default(sql`'shift-' || nextval('shift_id_seq')`),
    agencyId: text("agency_id").notNull().references(() => users.id),
    role: text().notNull(),
    date: date({ mode: "string" }).notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    status: shiftStatus().notNull().default("open"),
    claimedBy: text("claimed_by").references(() => users.id),
    createdAt: createdAt(),
    /**
     * F18: set when the owning agency or the admin deletes the shift. The row stays, so the audit log and the cancellation
     * history still point at it, but no list, count or lookup shows it again. Only an open shift can be deleted, and a
     * deleted shift can never be claimed: the check below holds it open and unclaimed for good.
     */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    check("shifts_filled_has_nurse", sql`(${t.status} = 'filled') = (${t.claimedBy} is not null)`),
    check("shifts_deleted_is_open", sql`${t.deletedAt} is null or (${t.status} = 'open' and ${t.claimedBy} is null)`),
    index("shifts_status_date_idx").on(t.status, t.date),
    // B14: `(claimed_by)` and `(claimed_by, agency_id)` in one index. "Does this nurse hold a shift of this agency?" (the directory's
    // visibility check) is one index-only probe, and `claimedBy=` on the lists still reads it by its first column.
    index("shifts_claimed_by_agency_idx").on(t.claimedBy, t.agencyId),
    // B5: the lists page in creation order, `length(id), id` ("shift-2" before "shift-10"), so Postgres can
    // read one page from the index instead of sorting every shift. Plain, then per agency and per status.
    index("shifts_order_idx").on(sql`length(${t.id})`, t.id),
    index("shifts_agency_order_idx").on(t.agencyId, sql`length(${t.id})`, t.id),
    index("shifts_agency_status_order_idx").on(t.agencyId, t.status, sql`length(${t.id})`, t.id),
    // `sort=date` on the shift lists, and the timesheet list (filled shifts only).
    index("shifts_date_order_idx").on(t.date, t.startTime, sql`length(${t.id})`, t.id),
    index("shifts_agency_date_order_idx").on(t.agencyId, t.date, t.startTime, sql`length(${t.id})`, t.id),
    index("shifts_filled_date_order_idx")
      .on(t.date, t.startTime, sql`length(${t.id})`, t.id)
      .where(sql`${t.status} = 'filled'`),
    index("shifts_role_trgm_idx").using("gin", t.role.op("gin_trgm_ops")),
    // F20: the role filter (`role=rn`, any case) in date order, so "open RN shifts, soonest first" reads one index range.
    index("shifts_role_date_order_idx").on(sql`lower(${t.role})`, t.date, t.startTime, sql`length(${t.id})`, t.id),
    index("shifts_id_trgm_idx").using("gin", t.id.op("gin_trgm_ops")),
    // B13: `q` inside a scope (an agency's shifts, a nurse's timesheets) in one probe: the scope column and the trigram
    // of the text column in one `btree_gin` index (migration 0006), so text that many other rows match costs nothing.
    index("shifts_agency_id_trgm_idx").using("gin", t.agencyId, t.id.op("gin_trgm_ops")),
    index("shifts_agency_role_trgm_idx").using("gin", t.agencyId, t.role.op("gin_trgm_ops")),
    index("shifts_claimed_by_id_trgm_idx").using("gin", t.claimedBy, t.id.op("gin_trgm_ops")),
    index("shifts_claimed_by_role_trgm_idx").using("gin", t.claimedBy, t.role.op("gin_trgm_ops")),
  ],
);

/** Seed credentials have no file. Uploaded ones keep the file in `file_data` (private, rule 31). */
export const credentials = pgTable(
  "credentials",
  {
    id: text().primaryKey().default(sql`'cred-' || nextval('credential_id_seq')`),
    nurseId: text("nurse_id").notNull().references(() => users.id),
    expiresOn: date("expires_on", { mode: "string" }).notNull(),
    status: credentialStatus().notNull().default("pending"),
    fileName: text("file_name"),
    fileType: text("file_type"),
    fileData: bytea("file_data"),
    createdAt: createdAt(),
    reviewedBy: text("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (t) => [
    index("credentials_nurse_idx").on(t.nurseId, t.status, t.expiresOn),
    // B5: newest first is `created_at, length(id), id` read backwards. Plain, and per nurse.
    index("credentials_created_idx").on(t.createdAt, sql`length(${t.id})`, t.id),
    index("credentials_nurse_created_idx").on(t.nurseId, t.createdAt, sql`length(${t.id})`, t.id),
    // F20: one status, oldest or newest first, is one index read (the review inbox opens on `pending`, oldest first). Replaces
    // `(status, created_at)`, its prefix.
    index("credentials_status_order_idx").on(t.status, t.createdAt, sql`length(${t.id})`, t.id),
    index("credentials_file_name_trgm_idx").using("gin", t.fileName.op("gin_trgm_ops")),
    // B12: `q` also matches the nurse id.
    index("credentials_nurse_id_trgm_idx").using("gin", t.nurseId.op("gin_trgm_ops")),
    // B13: a nurse's own credentials, searched by file name.
    index("credentials_nurse_file_name_trgm_idx").using("gin", t.nurseId, t.fileName.op("gin_trgm_ops")),
  ],
);

export const cancellations = pgTable(
  "cancellations",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    shiftId: text("shift_id").notNull().references(() => shifts.id),
    reason: cancelReason().notNull(),
    previousNurseId: text("previous_nurse_id").notNull().references(() => users.id),
    /** The agency that owns the shift, copied here so an agency's list reads this table's own index (B12). A shift's agency never changes. */
    agencyId: text("agency_id").notNull().references(() => users.id),
    cancelledBy: text("cancelled_by").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("cancellations_shift_idx").on(t.shiftId, t.createdAt),
    // B14: "did this nurse cancel a shift of this agency?" (the directory's visibility check) in one index-only probe.
    index("cancellations_nurse_agency_idx").on(t.previousNurseId, t.agencyId),
    index("cancellations_nurse_idx").on(t.previousNurseId, t.createdAt, t.id),
    // B5: newest first is `created_at, id` read backwards.
    index("cancellations_created_idx").on(t.createdAt, t.id),
    // B12: an agency's cancellations, newest first, read from this index alone. `q` on the shift id uses the trigram index.
    index("cancellations_agency_idx").on(t.agencyId, t.createdAt, t.id),
    // The owner screens filter an agency's cancellations by reason: `reason` is a filter, so it comes before the sort columns.
    index("cancellations_agency_reason_idx").on(t.agencyId, t.reason, t.createdAt, t.id),
    index("cancellations_shift_id_trgm_idx").using("gin", t.shiftId.op("gin_trgm_ops")),
    // B13: an agency's, or a nurse's, cancellations searched by shift id.
    index("cancellations_agency_shift_id_trgm_idx").using("gin", t.agencyId, t.shiftId.op("gin_trgm_ops")),
    index("cancellations_nurse_shift_id_trgm_idx").using("gin", t.previousNurseId, t.shiftId.op("gin_trgm_ops")),
  ],
);

/** One row per change and per denied attempt (rule 33). `actorId` is null for a failed login. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    createdAt: createdAt(),
    actorId: text("actor_id").references(() => users.id),
    action: text().notNull(),
    outcome: text({ enum: ["ok", "denied"] }).notNull(),
    target: text(),
    detail: jsonb().$type<Record<string, unknown>>(),
  },
  (t) => [
    // B5: newest first is `created_at, id` read backwards. These replace the old (created_at) and
    // (actor_id, created_at) indexes, which were their prefixes.
    index("audit_log_created_idx").on(t.createdAt, t.id),
    index("audit_log_actor_idx").on(t.actorId, t.createdAt, t.id),
    // The CSV export reads `outcome=denied` in batches of 1,000 down the whole log; without this it walks every row to find each batch.
    index("audit_log_outcome_idx").on(t.outcome, t.createdAt, t.id),
    // F20: the admin's action filter (`action=shift.claim`), newest first.
    index("audit_log_action_idx").on(t.action, t.createdAt, t.id),
    index("audit_log_action_trgm_idx").using("gin", t.action.op("gin_trgm_ops")),
    index("audit_log_target_trgm_idx").using("gin", t.target.op("gin_trgm_ops")),
  ],
);

/**
 * Failed-login counters (B6, `src/lib/login-limit.ts`). `key` is an HMAC of the address and email, or of the address alone,
 * never the raw values. A fixed window: `count` failures since `window_start`.
 */
export const loginAttempts = pgTable(
  "login_attempts",
  {
    key: text().primaryKey(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer().notNull(),
    /** Set once the block of this window has its audit row, so the next refusals in the same window write none (B17). */
    blockLogged: boolean("block_logged").notNull().default(false),
  },
  (t) => [index("login_attempts_window_idx").on(t.windowStart)],
);

/**
 * Every notification (B8, `src/lib/email/`). Written in the same transaction as the change it tells about, so a row never
 * exists for a change that did not happen. `status` and `reason` say what became of it: `held` with `no-sending-service`,
 * `reserved-address` (an address that can never receive mail) or `daily-cap`; `held` with `sending` for the moment between the
 * write and the send; then `sent` (reason `demo-inbox` when it went to the demo inbox instead) or `failed` with a short reason.
 * `recipient_address` is the intended recipient's address at that time, never the demo inbox's. No document contents and no
 * file names are ever put in `subject` or `body`.
 */
export const emailLog = pgTable(
  "email_log",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    recipientId: text("recipient_id").notNull().references(() => users.id),
    recipientAddress: text("recipient_address").notNull(),
    kind: emailKind().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    /** The shift a `shift-claimed` or `shift-cancelled` email is about. */
    shiftId: text("shift_id").references(() => shifts.id),
    /** The credential a `credential-reviewed` email is about. */
    credentialId: text("credential_id").references(() => credentials.id),
    status: emailStatus().notNull(),
    reason: text(),
    createdAt: createdAt(),
  },
  (t) => [
    check("email_log_one_subject", sql`(${t.shiftId} is not null) <> (${t.credentialId} is not null)`),
    // The admin list: newest first is `created_at, id` read backwards, plain and under each filter (`kind`, `status` come first
    // because they are equality filters), so a page is read from one index whatever the filter.
    index("email_log_created_idx").on(t.createdAt, t.id),
    index("email_log_kind_idx").on(t.kind, t.createdAt, t.id),
    index("email_log_status_idx").on(t.status, t.createdAt, t.id),
    // `q` on the recipient's name goes through the foreign key.
    index("email_log_recipient_idx").on(t.recipientId, t.createdAt, t.id),
    // `q` on the subject and on the address, found with a trigram index each (src/lib/search.ts).
    index("email_log_subject_trgm_idx").using("gin", t.subject.op("gin_trgm_ops")),
    index("email_log_address_trgm_idx").using("gin", t.recipientAddress.op("gin_trgm_ops")),
  ],
);
