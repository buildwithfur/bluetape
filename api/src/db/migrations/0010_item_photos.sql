CREATE TABLE "item_photos" (
	"family_id" text NOT NULL,
	"item" text NOT NULL,
	"photo_id" text NOT NULL,
	"thumbnail_photo_id" text,
	"updated_by" text,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "item_photos_family_id_item_pk" PRIMARY KEY("family_id","item")
);
--> statement-breakpoint
ALTER TABLE "item_photos" ADD CONSTRAINT "item_photos_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_photos" ADD CONSTRAINT "item_photos_photo_id_files_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_photos" ADD CONSTRAINT "item_photos_thumbnail_photo_id_files_id_fk" FOREIGN KEY ("thumbnail_photo_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_photos" ADD CONSTRAINT "item_photos_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;