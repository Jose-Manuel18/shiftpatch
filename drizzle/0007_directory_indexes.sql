-- B14: the directory (`GET /api/directory`) asks, for one nurse and one agency, "does this nurse hold, or did they cancel, a shift of this agency?".
-- Each question is one index-only probe. `shifts_claimed_by_agency_idx` replaces `shifts_claimed_by_idx`, whose column is its first.
DROP INDEX "shifts_claimed_by_idx";--> statement-breakpoint
CREATE INDEX "cancellations_nurse_agency_idx" ON "cancellations" USING btree ("previous_nurse_id","agency_id");--> statement-breakpoint
CREATE INDEX "shifts_claimed_by_agency_idx" ON "shifts" USING btree ("claimed_by","agency_id");