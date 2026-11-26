-- AGENTS.md rule 23: a nurse cannot hold two shifts that overlap in time.
-- `during` is half-open [start, end), so touching shifts (07:00 end, 07:00 start) do not overlap (rule 22).
-- An end time at or before the start time means the shift ends the next day (rule 20).
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "during" tsrange GENERATED ALWAYS AS (
	tsrange(
		"date" + "start_time",
		"date" + "end_time" + CASE WHEN "end_time" <= "start_time" THEN interval '1 day' ELSE interval '0' END
	)
) STORED;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_no_overlap_per_nurse"
	EXCLUDE USING gist ("claimed_by" WITH =, "during" WITH &&) WHERE ("claimed_by" IS NOT NULL);
