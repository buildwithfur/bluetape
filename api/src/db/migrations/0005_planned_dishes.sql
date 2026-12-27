CREATE TABLE "planned_dishes" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"date" text NOT NULL,
	"meal" text NOT NULL,
	"name" text NOT NULL,
	"name_locale" text,
	"recipe_id" text,
	"ingredients" text[] DEFAULT '{}' NOT NULL,
	"created_by" text,
	"created_at" bigint NOT NULL,
	CONSTRAINT "planned_dishes_meal_check" CHECK ("planned_dishes"."meal" in ('breakfast', 'lunch', 'dinner', 'snacks'))
);
--> statement-breakpoint
ALTER TABLE "planned_dishes" ADD CONSTRAINT "planned_dishes_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_dishes" ADD CONSTRAINT "planned_dishes_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_dishes" ADD CONSTRAINT "planned_dishes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planned_dishes_family_date_idx" ON "planned_dishes" USING btree ("family_id","date");--> statement-breakpoint
CREATE INDEX "planned_dishes_recipe_id_idx" ON "planned_dishes" USING btree ("recipe_id");