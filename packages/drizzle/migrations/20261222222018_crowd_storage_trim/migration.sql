DROP INDEX "observations"."snap_tests_location_id_idx";--> statement-breakpoint
CREATE INDEX "snap_tests_location_id_idx" ON "observations"."snap_tests" ("location_id") WHERE "location_id" IS NOT NULL;--> statement-breakpoint
DROP INDEX "observations"."snap_tests_official_site_id_idx";--> statement-breakpoint
CREATE INDEX "snap_tests_official_site_id_idx" ON "observations"."snap_tests" ("official_site_id") WHERE "official_site_id" IS NOT NULL;--> statement-breakpoint
DROP INDEX "observations"."snap_tests_other_site_id_idx";--> statement-breakpoint
CREATE INDEX "snap_tests_other_site_id_idx" ON "observations"."snap_tests" ("other_site_id") WHERE "other_site_id" IS NOT NULL;--> statement-breakpoint
DROP INDEX "observations"."snap_tests_candidate_id_idx";--> statement-breakpoint
CREATE INDEX "snap_tests_candidate_id_idx" ON "observations"."snap_tests" ("candidate_id") WHERE "candidate_id" IS NOT NULL;