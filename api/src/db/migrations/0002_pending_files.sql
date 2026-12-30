CREATE TABLE "pending_files" (
	"id" text PRIMARY KEY NOT NULL,
	"content_type" text NOT NULL,
	"size" bigint NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "pending_files_created_at_idx" ON "pending_files" USING btree ("created_at");