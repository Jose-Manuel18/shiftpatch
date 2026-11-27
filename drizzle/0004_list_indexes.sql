DROP INDEX "shifts_agency_idx";--> statement-breakpoint
DROP INDEX "audit_log_created_idx";--> statement-breakpoint
DROP INDEX "audit_log_actor_idx";--> statement-breakpoint
DROP INDEX "cancellations_nurse_idx";--> statement-breakpoint
CREATE INDEX "audit_log_outcome_idx" ON "audit_log" USING btree ("outcome","created_at","id");--> statement-breakpoint
CREATE INDEX "cancellations_created_idx" ON "cancellations" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "credentials_created_idx" ON "credentials" USING btree ("created_at",length("id"),"id");--> statement-breakpoint
CREATE INDEX "credentials_nurse_created_idx" ON "credentials" USING btree ("nurse_id","created_at",length("id"),"id");--> statement-breakpoint
CREATE INDEX "shifts_order_idx" ON "shifts" USING btree (length("id"),"id");--> statement-breakpoint
CREATE INDEX "shifts_agency_order_idx" ON "shifts" USING btree ("agency_id",length("id"),"id");--> statement-breakpoint
CREATE INDEX "shifts_agency_status_order_idx" ON "shifts" USING btree ("agency_id","status",length("id"),"id");--> statement-breakpoint
CREATE INDEX "shifts_date_order_idx" ON "shifts" USING btree ("date","start_time",length("id"),"id");--> statement-breakpoint
CREATE INDEX "shifts_agency_date_order_idx" ON "shifts" USING btree ("agency_id","date","start_time",length("id"),"id");--> statement-breakpoint
CREATE INDEX "shifts_filled_date_order_idx" ON "shifts" USING btree ("date","start_time",length("id"),"id") WHERE "shifts"."status" = 'filled';--> statement-breakpoint
CREATE INDEX "audit_log_created_idx" ON "audit_log" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "audit_log_actor_idx" ON "audit_log" USING btree ("actor_id","created_at","id");--> statement-breakpoint
CREATE INDEX "cancellations_nurse_idx" ON "cancellations" USING btree ("previous_nurse_id","created_at","id");