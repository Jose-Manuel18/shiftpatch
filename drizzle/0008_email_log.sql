CREATE TYPE "public"."email_kind" AS ENUM('shift-claimed', 'shift-cancelled', 'credential-reviewed');--> statement-breakpoint
CREATE TYPE "public"."email_status" AS ENUM('held', 'sent', 'failed');--> statement-breakpoint
CREATE TABLE "email_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"recipient_id" text NOT NULL,
	"recipient_address" text NOT NULL,
	"kind" "email_kind" NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"shift_id" text,
	"credential_id" text,
	"status" "email_status" NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_log_one_subject" CHECK (("email_log"."shift_id" is not null) <> ("email_log"."credential_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "email_log" ADD CONSTRAINT "email_log_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_log" ADD CONSTRAINT "email_log_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_log" ADD CONSTRAINT "email_log_credential_id_credentials_id_fk" FOREIGN KEY ("credential_id") REFERENCES "public"."credentials"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_log_created_idx" ON "email_log" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "email_log_kind_idx" ON "email_log" USING btree ("kind","created_at","id");--> statement-breakpoint
CREATE INDEX "email_log_status_idx" ON "email_log" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "email_log_recipient_idx" ON "email_log" USING btree ("recipient_id","created_at","id");--> statement-breakpoint
CREATE INDEX "email_log_subject_trgm_idx" ON "email_log" USING gin ("subject" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "email_log_address_trgm_idx" ON "email_log" USING gin ("recipient_address" gin_trgm_ops);