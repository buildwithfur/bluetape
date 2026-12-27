ALTER TABLE "routines" ADD COLUMN "days_of_week" integer[];--> statement-breakpoint
UPDATE "routines" SET "days_of_week" = ARRAY["day_of_week"] WHERE "frequency" = 'weekly' AND "day_of_week" IS NOT NULL;
