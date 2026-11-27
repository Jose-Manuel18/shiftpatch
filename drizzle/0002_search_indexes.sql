-- B3: search (`q`) on the lists is "contains, any case" (ILIKE '%text%'). A trigram index lets Postgres
-- answer that from the index instead of reading every row.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX "audit_log_action_trgm_idx" ON "audit_log" USING gin ("action" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "audit_log_target_trgm_idx" ON "audit_log" USING gin ("target" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "credentials_file_name_trgm_idx" ON "credentials" USING gin ("file_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "shifts_role_trgm_idx" ON "shifts" USING gin ("role" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "shifts_id_trgm_idx" ON "shifts" USING gin ("id" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "users_name_trgm_idx" ON "users" USING gin ("name" gin_trgm_ops);