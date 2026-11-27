-- B12: a cancellation carries its own agency, so an agency's list reads one index on this table instead of joining `shifts`.
-- Production and QA already hold cancellations, so the column is added empty, filled from the shift, and only then made NOT NULL.
-- A shift's agency never changes, so the copy cannot go stale.
ALTER TABLE "cancellations" ADD COLUMN "agency_id" text;--> statement-breakpoint
UPDATE "cancellations" SET "agency_id" = "shifts"."agency_id" FROM "shifts" WHERE "shifts"."id" = "cancellations"."shift_id";--> statement-breakpoint
ALTER TABLE "cancellations" ALTER COLUMN "agency_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cancellations" ADD CONSTRAINT "cancellations_agency_id_users_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cancellations_agency_idx" ON "cancellations" USING btree ("agency_id","created_at","id");--> statement-breakpoint
CREATE INDEX "cancellations_agency_reason_idx" ON "cancellations" USING btree ("agency_id","reason","created_at","id");--> statement-breakpoint
CREATE INDEX "cancellations_shift_id_trgm_idx" ON "cancellations" USING gin ("shift_id" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "credentials_nurse_id_trgm_idx" ON "credentials" USING gin ("nurse_id" gin_trgm_ops);
