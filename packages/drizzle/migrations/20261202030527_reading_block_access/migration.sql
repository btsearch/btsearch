CREATE TYPE "reading_block_access" AS ENUM('nonRoot', 'root', 'both');--> statement-breakpoint
ALTER TABLE "observations"."reading_blocks" ADD COLUMN "access" "reading_block_access" DEFAULT 'both'::"reading_block_access" NOT NULL;
--> statement-breakpoint
UPDATE "observations"."reading_blocks" SET "access" = 'nonRoot'
WHERE "modem_family" = 'samsung' AND "fields" = '{pci,channel}' AND "mode" = 'corroborate'
	AND "reason" = 'Samsung modems, Exynos and Tensor, sometimes report the PCI or the channel of another cell'
	AND "rats" IS NULL AND "roles" IS NULL AND "sdk_int_min" IS NULL AND "sdk_int_max" IS NULL AND "radio_version_prefix" IS NULL;
