-- B13: a search (`q`) inside a small scope (one agency, one nurse) used to read every row of the whole table that matches the text,
-- then drop the ones outside the scope. `btree_gin` lets one GIN index hold the scope column and the trigram of the text column,
-- so "this agency AND text like %lpn%" is a single index probe. Needs `pg_trgm` (migration 0002).
CREATE EXTENSION IF NOT EXISTS btree_gin;--> statement-breakpoint
CREATE INDEX "cancellations_agency_shift_id_trgm_idx" ON "cancellations" USING gin ("agency_id","shift_id" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "cancellations_nurse_shift_id_trgm_idx" ON "cancellations" USING gin ("previous_nurse_id","shift_id" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "credentials_nurse_file_name_trgm_idx" ON "credentials" USING gin ("nurse_id","file_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "shifts_agency_id_trgm_idx" ON "shifts" USING gin ("agency_id","id" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "shifts_agency_role_trgm_idx" ON "shifts" USING gin ("agency_id","role" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "shifts_claimed_by_id_trgm_idx" ON "shifts" USING gin ("claimed_by","id" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "shifts_claimed_by_role_trgm_idx" ON "shifts" USING gin ("claimed_by","role" gin_trgm_ops);