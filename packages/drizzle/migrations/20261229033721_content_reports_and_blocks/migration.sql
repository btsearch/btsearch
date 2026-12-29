CREATE TYPE "report_reason" AS ENUM('spam', 'harassment', 'hate', 'explicit', 'illegal', 'privacy', 'other');--> statement-breakpoint
CREATE TYPE "report_target" AS ENUM('comment', 'photo', 'list', 'user');--> statement-breakpoint
CREATE TYPE "reported_content_status" AS ENUM('open', 'kept', 'removed');--> statement-breakpoint
ALTER TYPE "notification_type" ADD VALUE 'comment_mention';--> statement-breakpoint
CREATE TABLE "comment_mentions" (
	"comment_id" uuid,
	"user_id" uuid,
	"username" varchar(25) NOT NULL,
	"notified_at" timestamp with time zone,
	CONSTRAINT "comment_mentions_pkey" PRIMARY KEY("comment_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "content_reports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"reported_content_id" uuid NOT NULL,
	"reporter_id" uuid,
	"reason" "report_reason" NOT NULL,
	"note" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_reports_content_reporter_unique" UNIQUE("reported_content_id","reporter_id")
);
--> statement-breakpoint
CREATE TABLE "hidden_content" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"user_id" uuid NOT NULL,
	"comment_id" uuid,
	"list_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hidden_content_user_comment_unique" UNIQUE("user_id","comment_id"),
	CONSTRAINT "hidden_content_user_list_unique" UNIQUE("user_id","list_id"),
	CONSTRAINT "hidden_content_one_target" CHECK (num_nonnulls("comment_id", "list_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "reported_content" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"target_type" "report_target" NOT NULL,
	"comment_id" uuid,
	"location_photo_id" integer,
	"list_id" integer,
	"reported_user_id" uuid,
	"author_id" uuid,
	"station_id" integer,
	"excerpt" text,
	"status" "reported_content_status" DEFAULT 'open'::"reported_content_status" NOT NULL,
	"resolved_by_id" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reported_content_one_target" CHECK (num_nonnulls("comment_id", "location_photo_id", "list_id", "reported_user_id") <= 1),
	CONSTRAINT "reported_content_resolved_at" CHECK (("status" = 'open') = ("resolved_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "auth"."user_blocks" (
	"user_id" uuid,
	"blocked_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_blocks_pkey" PRIMARY KEY("user_id","blocked_user_id"),
	CONSTRAINT "user_blocks_not_self" CHECK ("user_id" <> "blocked_user_id")
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "comment_id" uuid;--> statement-breakpoint
CREATE INDEX "comment_mentions_user_id_idx" ON "comment_mentions" ("user_id");--> statement-breakpoint
CREATE INDEX "content_reports_reporter_id_idx" ON "content_reports" ("reporter_id");--> statement-breakpoint
CREATE INDEX "hidden_content_comment_id_idx" ON "hidden_content" ("comment_id");--> statement-breakpoint
CREATE INDEX "hidden_content_list_id_idx" ON "hidden_content" ("list_id");--> statement-breakpoint
CREATE INDEX "notifications_comment_id_idx" ON "notifications" ("comment_id") WHERE "comment_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "reported_content_open_comment_unique" ON "reported_content" ("comment_id") WHERE "status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "reported_content_open_photo_unique" ON "reported_content" ("location_photo_id") WHERE "status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "reported_content_open_list_unique" ON "reported_content" ("list_id") WHERE "status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "reported_content_open_user_unique" ON "reported_content" ("reported_user_id") WHERE "status" = 'open';--> statement-breakpoint
CREATE INDEX "reported_content_status_created_at_idx" ON "reported_content" ("status","created_at");--> statement-breakpoint
CREATE INDEX "reported_content_station_id_idx" ON "reported_content" ("station_id");--> statement-breakpoint
CREATE INDEX "reported_content_author_id_idx" ON "reported_content" ("author_id");--> statement-breakpoint
CREATE INDEX "user_blocks_blocked_user_id_idx" ON "auth"."user_blocks" ("blocked_user_id");--> statement-breakpoint
ALTER TABLE "comment_mentions" ADD CONSTRAINT "comment_mentions_comment_id_station_comments_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "station_comments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "comment_mentions" ADD CONSTRAINT "comment_mentions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_reported_content_id_reported_content_id_fkey" FOREIGN KEY ("reported_content_id") REFERENCES "reported_content"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_reporter_id_users_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "hidden_content" ADD CONSTRAINT "hidden_content_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "hidden_content" ADD CONSTRAINT "hidden_content_comment_id_station_comments_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "station_comments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "hidden_content" ADD CONSTRAINT "hidden_content_list_id_user_lists_id_fkey" FOREIGN KEY ("list_id") REFERENCES "user_lists"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_comment_id_station_comments_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "station_comments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "reported_content" ADD CONSTRAINT "reported_content_comment_id_station_comments_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "station_comments"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "reported_content" ADD CONSTRAINT "reported_content_location_photo_id_location_photos_id_fkey" FOREIGN KEY ("location_photo_id") REFERENCES "location_photos"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "reported_content" ADD CONSTRAINT "reported_content_list_id_user_lists_id_fkey" FOREIGN KEY ("list_id") REFERENCES "user_lists"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "reported_content" ADD CONSTRAINT "reported_content_reported_user_id_users_id_fkey" FOREIGN KEY ("reported_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "reported_content" ADD CONSTRAINT "reported_content_author_id_users_id_fkey" FOREIGN KEY ("author_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "reported_content" ADD CONSTRAINT "reported_content_station_id_stations_id_fkey" FOREIGN KEY ("station_id") REFERENCES "stations"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "reported_content" ADD CONSTRAINT "reported_content_resolved_by_id_users_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "auth"."user_blocks" ADD CONSTRAINT "user_blocks_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "auth"."user_blocks" ADD CONSTRAINT "user_blocks_blocked_user_id_users_id_fkey" FOREIGN KEY ("blocked_user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;