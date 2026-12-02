ALTER TYPE "sample_drop_reason" ADD VALUE IF NOT EXISTS 'blockedRule' BEFORE 'noLevel';--> statement-breakpoint
CREATE TABLE "observations"."carrier_sets" (
	"anchor_cell_id" integer,
	"members_key" text,
	"members" jsonb NOT NULL,
	"held" boolean,
	"sample_count" integer NOT NULL,
	"contributor_bits" bigint NOT NULL,
	"first_seen_on" date NOT NULL,
	"last_seen_on" date NOT NULL,
	CONSTRAINT "carrier_sets_pkey" PRIMARY KEY("anchor_cell_id","members_key","held")
) WITH (fillfactor = 85, autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.01);
--> statement-breakpoint
ALTER TABLE "observations"."carrier_sets" ADD CONSTRAINT "carrier_sets_anchor_cell_id_observed_cells_id_fkey" FOREIGN KEY ("anchor_cell_id") REFERENCES "observations"."observed_cells"("id") ON DELETE CASCADE ON UPDATE CASCADE;