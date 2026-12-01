-- F20: scale indexes. The directory's `q` finds part of an id or an email with a trigram index each, and the admin's People
-- list pages by name (all, or one role) from a btree. The credential review inbox reads one status oldest or newest first from
-- one index. The audit log's action filter reads one action newest first. The shift lists' role filter reads one role in date order.
DROP INDEX "credentials_status_idx";--> statement-breakpoint
CREATE INDEX "audit_log_action_idx" ON "audit_log" USING btree ("action","created_at","id");--> statement-breakpoint
CREATE INDEX "credentials_status_order_idx" ON "credentials" USING btree ("status","created_at",length("id"),"id");--> statement-breakpoint
CREATE INDEX "shifts_role_date_order_idx" ON "shifts" USING btree (lower("role"),"date","start_time",length("id"),"id");--> statement-breakpoint
CREATE INDEX "users_id_trgm_idx" ON "users" USING gin ("id" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "users_email_trgm_idx" ON "users" USING gin ("email" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "users_name_order_idx" ON "users" USING btree ("name","id");--> statement-breakpoint
CREATE INDEX "users_role_name_order_idx" ON "users" USING btree ("role","name","id");