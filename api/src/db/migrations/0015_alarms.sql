CREATE TABLE "alarm_deliveries" (
	"alarm_id" text NOT NULL,
	"phone_id" text NOT NULL,
	"sent_revision" integer DEFAULT 0 NOT NULL,
	"sent_at" bigint,
	"held_revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "alarm_deliveries_alarm_id_phone_id_pk" PRIMARY KEY("alarm_id","phone_id")
);
--> statement-breakpoint
CREATE TABLE "alarm_events" (
	"id" text PRIMARY KEY NOT NULL,
	"alarm_id" text NOT NULL,
	"event" text NOT NULL,
	"at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alarms" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text,
	"user_id" text NOT NULL,
	"task_id" text,
	"routine_id" text,
	"date" text NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"ring_at" bigint NOT NULL,
	"again" boolean NOT NULL,
	"set_by" text,
	"state" text DEFAULT 'on' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" bigint NOT NULL,
	"done_at" bigint,
	"notified_at" bigint,
	"told_missed_at" bigint,
	"told_done_at" bigint,
	CONSTRAINT "alarms_kind_check" CHECK ("alarms"."kind" in ('notification', 'alarm')),
	CONSTRAINT "alarms_state_check" CHECK ("alarms"."state" in ('on', 'done', 'off'))
);
--> statement-breakpoint
CREATE TABLE "phones" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"key_hash" text NOT NULL,
	"platform" text NOT NULL,
	"push_token" text,
	"rings" boolean NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "phones_platform_check" CHECK ("phones"."platform" in ('ios', 'android'))
);
--> statement-breakpoint
ALTER TABLE "family_members" ADD COLUMN "always_rings" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "reminder" text;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "reminder_by" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "reminder" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "reminder_by" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "quiet_hours" jsonb;--> statement-breakpoint
ALTER TABLE "alarm_deliveries" ADD CONSTRAINT "alarm_deliveries_alarm_id_alarms_id_fk" FOREIGN KEY ("alarm_id") REFERENCES "public"."alarms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_deliveries" ADD CONSTRAINT "alarm_deliveries_phone_id_phones_id_fk" FOREIGN KEY ("phone_id") REFERENCES "public"."phones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_events" ADD CONSTRAINT "alarm_events_alarm_id_alarms_id_fk" FOREIGN KEY ("alarm_id") REFERENCES "public"."alarms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "alarms_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "alarms_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "alarms_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "alarms_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "alarms_set_by_users_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phones" ADD CONSTRAINT "phones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alarm_events_alarm_id_idx" ON "alarm_events" USING btree ("alarm_id");--> statement-breakpoint
CREATE UNIQUE INDEX "alarms_task_unique" ON "alarms" USING btree ("task_id","date","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "alarms_routine_unique" ON "alarms" USING btree ("routine_id","date","user_id");--> statement-breakpoint
CREATE INDEX "alarms_ring_at_idx" ON "alarms" USING btree ("ring_at");--> statement-breakpoint
CREATE INDEX "alarms_family_id_idx" ON "alarms" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "alarms_user_id_idx" ON "alarms" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "phones_key_hash_unique" ON "phones" USING btree ("key_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "phones_push_token_unique" ON "phones" USING btree ("push_token");--> statement-breakpoint
CREATE INDEX "phones_user_id_idx" ON "phones" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_reminder_by_users_id_fk" FOREIGN KEY ("reminder_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_reminder_by_users_id_fk" FOREIGN KEY ("reminder_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_reminder_check" CHECK ("routines"."reminder" in ('notification', 'alarm', 'urgent'));--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_reminder_check" CHECK ("tasks"."reminder" in ('notification', 'alarm', 'urgent'));