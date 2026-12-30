CREATE TABLE "pantry_items" (
	"family_id" text NOT NULL,
	"item" text NOT NULL,
	"name" text NOT NULL,
	"name_locale" text,
	"at_home" boolean NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "pantry_items_family_id_item_pk" PRIMARY KEY("family_id","item")
);
--> statement-breakpoint
ALTER TABLE "pantry_items" ADD CONSTRAINT "pantry_items_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;