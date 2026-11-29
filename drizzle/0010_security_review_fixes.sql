ALTER TABLE "email_log" ADD COLUMN "caused_by" text;--> statement-breakpoint
ALTER TABLE "login_attempts" ADD COLUMN "block_logged" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "email_log" ADD CONSTRAINT "email_log_caused_by_users_id_fk" FOREIGN KEY ("caused_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_log_caused_by_idx" ON "email_log" USING btree ("caused_by","created_at");