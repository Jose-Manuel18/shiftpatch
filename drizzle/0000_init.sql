CREATE TYPE "public"."cancel_reason" AS ENUM('no-show', 'advance');--> statement-breakpoint
CREATE TYPE "public"."credential_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."shift_status" AS ENUM('open', 'filled');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('nurse', 'agency', 'admin');--> statement-breakpoint
CREATE SEQUENCE "public"."credential_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."shift_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"outcome" text NOT NULL,
	"target" text,
	"detail" jsonb
);
--> statement-breakpoint
CREATE TABLE "cancellations" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"shift_id" text NOT NULL,
	"reason" "cancel_reason" NOT NULL,
	"previous_nurse_id" text NOT NULL,
	"cancelled_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credentials" (
	"id" text PRIMARY KEY DEFAULT 'cred-' || nextval('credential_id_seq') NOT NULL,
	"nurse_id" text NOT NULL,
	"expires_on" date NOT NULL,
	"status" "credential_status" DEFAULT 'pending' NOT NULL,
	"file_name" text,
	"file_type" text,
	"file_data" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "shifts" (
	"id" text PRIMARY KEY DEFAULT 'shift-' || nextval('shift_id_seq') NOT NULL,
	"agency_id" text NOT NULL,
	"role" text NOT NULL,
	"date" date NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"status" "shift_status" DEFAULT 'open' NOT NULL,
	"claimed_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shifts_filled_has_nurse" CHECK (("shifts"."status" = 'filled') = ("shifts"."claimed_by" is not null))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"role" "user_role" NOT NULL,
	"password_hash" text NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cancellations" ADD CONSTRAINT "cancellations_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cancellations" ADD CONSTRAINT "cancellations_previous_nurse_id_users_id_fk" FOREIGN KEY ("previous_nurse_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cancellations" ADD CONSTRAINT "cancellations_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_nurse_id_users_id_fk" FOREIGN KEY ("nurse_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_agency_id_users_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_claimed_by_users_id_fk" FOREIGN KEY ("claimed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_created_idx" ON "audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_log_actor_idx" ON "audit_log" USING btree ("actor_id","created_at");--> statement-breakpoint
CREATE INDEX "cancellations_shift_idx" ON "cancellations" USING btree ("shift_id","created_at");--> statement-breakpoint
CREATE INDEX "cancellations_nurse_idx" ON "cancellations" USING btree ("previous_nurse_id","created_at");--> statement-breakpoint
CREATE INDEX "credentials_nurse_idx" ON "credentials" USING btree ("nurse_id","status","expires_on");--> statement-breakpoint
CREATE INDEX "credentials_status_idx" ON "credentials" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "shifts_agency_idx" ON "shifts" USING btree ("agency_id","date");--> statement-breakpoint
CREATE INDEX "shifts_status_date_idx" ON "shifts" USING btree ("status","date");--> statement-breakpoint
CREATE INDEX "shifts_claimed_by_idx" ON "shifts" USING btree ("claimed_by");