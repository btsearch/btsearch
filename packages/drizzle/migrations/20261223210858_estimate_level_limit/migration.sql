DROP TABLE IF EXISTS "observations"."trail_levels";--> statement-breakpoint
ALTER TABLE "observations"."group_estimates" ADD COLUMN "level_limit_m" integer;--> statement-breakpoint
ALTER TABLE "observations"."site_estimates" ADD COLUMN "level_limit_m" integer;--> statement-breakpoint
ALTER TABLE "observations"."group_estimates" ADD CONSTRAINT "group_estimates_level_limit_positive" CHECK ("level_limit_m" > 0);--> statement-breakpoint
ALTER TABLE "observations"."site_estimates" ADD CONSTRAINT "site_estimates_level_limit_positive" CHECK ("level_limit_m" > 0);