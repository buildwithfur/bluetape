ALTER TABLE "routines" DROP CONSTRAINT "routines_frequency_check";--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "assignee_id" text;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "time_of_day" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "assignee_id" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "time_of_day" text;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_frequency_check" CHECK ("routines"."frequency" in ('daily', 'weekdays', 'weekly', 'monthly'));