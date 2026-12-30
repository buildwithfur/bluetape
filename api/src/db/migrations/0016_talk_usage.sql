CREATE TABLE "talk_usage" (
	"family_id" text NOT NULL,
	"month" text NOT NULL,
	"seconds" integer NOT NULL,
	CONSTRAINT "talk_usage_family_id_month_pk" PRIMARY KEY("family_id","month")
);
--> statement-breakpoint
ALTER TABLE "talk_usage" ADD CONSTRAINT "talk_usage_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;