CREATE TABLE "api_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"key_hash" text NOT NULL,
	"key_prefix" text,
	"family_id" text NOT NULL,
	"label" text,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"revoked_at" bigint
);
--> statement-breakpoint
CREATE TABLE "content_translations" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"field" text NOT NULL,
	"target_locale" text NOT NULL,
	"source_hash" text NOT NULL,
	"generation" bigint DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"detected_source_locale" text,
	"normalized_source" text,
	"translated_text" text,
	"provider" text,
	"model" text,
	"error_code" text,
	"retry_after" bigint,
	"lease_expires_at" bigint,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "content_translations_entity_type_check" CHECK ("content_translations"."entity_type" in ('task', 'routine', 'page', 'groceryItem', 'recipe', 'recipeIngredient', 'recipeStep')),
	CONSTRAINT "content_translations_field_check" CHECK ("content_translations"."field" in ('title', 'note', 'description', 'content', 'location', 'name', 'notes', 'text')),
	CONSTRAINT "content_translations_status_check" CHECK ("content_translations"."status" in ('pending', 'ready', 'source_is_target', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "deletion_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"requested_at" bigint NOT NULL,
	"completed_at" bigint
);
--> statement-breakpoint
CREATE TABLE "families" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"invite_token" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "family_members" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"display_name" text NOT NULL,
	"joined_at" bigint NOT NULL,
	"invited_by" text,
	CONSTRAINT "family_members_role_check" CHECK ("family_members"."role" in ('admin', 'user'))
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"family_id" text NOT NULL,
	"uploaded_by" text,
	"content_type" text NOT NULL,
	"size" bigint NOT NULL,
	"status" text DEFAULT 'ready' NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "files_status_check" CHECK ("files"."status" in ('pending', 'ready'))
);
--> statement-breakpoint
CREATE TABLE "grocery_items" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"name" text NOT NULL,
	"name_locale" text,
	"count" integer,
	"quantity" text,
	"status" text NOT NULL,
	"added_by" text,
	"bought_at" bigint,
	"bought_by" text,
	"created_at" bigint NOT NULL,
	CONSTRAINT "grocery_items_status_check" CHECK ("grocery_items"."status" in ('pending', 'bought'))
);
--> statement-breakpoint
CREATE TABLE "links" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"source_page_id" text NOT NULL,
	"target_title" text NOT NULL,
	"target_page_id" text
);
--> statement-breakpoint
CREATE TABLE "pages" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"title" text NOT NULL,
	"title_locale" text,
	"slug" text NOT NULL,
	"type" text NOT NULL,
	"content" text NOT NULL,
	"content_locale" text,
	"location" text,
	"location_locale" text,
	"photo_id" text,
	"thumbnail_photo_id" text,
	"pinned_to_today" boolean,
	"created_by" text,
	"updated_by" text,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "pages_type_check" CHECK ("pages"."type" in ('item', 'rule'))
);
--> statement-breakpoint
CREATE TABLE "recipe_import_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"recipe_id" text NOT NULL,
	"source_url" text NOT NULL,
	"normalized_source_url" text NOT NULL,
	"source_type" text NOT NULL,
	"source_domain" text NOT NULL,
	"target_locale" text,
	"pipeline_version" integer,
	"created_by" text,
	"status" text NOT NULL,
	"stage" text NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"lease_token" text,
	"lease_expires_at" bigint,
	"last_error_code" text,
	"last_error_message" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "recipe_import_jobs_status_check" CHECK ("recipe_import_jobs"."status" in ('queued', 'processing', 'needs_review', 'failed', 'published')),
	CONSTRAINT "recipe_import_jobs_stage_check" CHECK ("recipe_import_jobs"."stage" in ('queued', 'reading_source', 'reading_caption', 'transcribing', 'extracting_recipe', 'needs_review', 'failed', 'published'))
);
--> statement-breakpoint
CREATE TABLE "recipe_ingredients" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"recipe_id" text NOT NULL,
	"section" text,
	"text" text NOT NULL,
	"source_locale" text,
	"sort_order" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recipe_steps" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"recipe_id" text NOT NULL,
	"section" text,
	"text" text NOT NULL,
	"source_locale" text,
	"sort_order" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recipes" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"title" text NOT NULL,
	"title_locale" text,
	"status" text NOT NULL,
	"source_url" text NOT NULL,
	"normalized_source_url" text NOT NULL,
	"source_type" text NOT NULL,
	"source_domain" text NOT NULL,
	"source_name" text,
	"source_image_url" text,
	"source_image_storage_id" text,
	"source_language" text,
	"notes" text,
	"notes_locale" text,
	"search_text" text NOT NULL,
	"ingredient_count" integer NOT NULL,
	"step_count" integer NOT NULL,
	"created_by" text,
	"updated_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"reviewed_at" bigint,
	"manually_edited_at" bigint,
	CONSTRAINT "recipes_status_check" CHECK ("recipes"."status" in ('draft', 'published')),
	CONSTRAINT "recipes_source_type_check" CHECK ("recipes"."source_type" in ('tiktok', 'instagram', 'youtube', 'website'))
);
--> statement-breakpoint
CREATE TABLE "routine_completions" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"routine_id" text NOT NULL,
	"date" text NOT NULL,
	"completed_by" text
);
--> statement-breakpoint
CREATE TABLE "routines" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"title" text NOT NULL,
	"title_locale" text,
	"description" text,
	"description_locale" text,
	"frequency" text NOT NULL,
	"day_of_week" integer,
	"day_of_month" integer,
	"page_id" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	CONSTRAINT "routines_frequency_check" CHECK ("routines"."frequency" in ('daily', 'weekly', 'monthly'))
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"title" text NOT NULL,
	"title_locale" text,
	"note" text,
	"note_locale" text,
	"status" text NOT NULL,
	"due_date" text,
	"created_by" text,
	"completed_at" bigint,
	"created_at" bigint NOT NULL,
	CONSTRAINT "tasks_status_check" CHECK ("tasks"."status" in ('pending', 'done'))
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"display_name" text NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"timezone" text DEFAULT 'Asia/Singapore' NOT NULL,
	"current_family_id" text,
	"auto_translate_enabled" boolean DEFAULT false NOT NULL,
	"username" text
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text,
	"name" text,
	"legacy_id" text,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_translations" ADD CONSTRAINT "content_translations_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "families" ADD CONSTRAINT "families_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_members" ADD CONSTRAINT "family_members_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_members" ADD CONSTRAINT "family_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_members" ADD CONSTRAINT "family_members_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grocery_items" ADD CONSTRAINT "grocery_items_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grocery_items" ADD CONSTRAINT "grocery_items_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grocery_items" ADD CONSTRAINT "grocery_items_bought_by_users_id_fk" FOREIGN KEY ("bought_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_source_page_id_pages_id_fk" FOREIGN KEY ("source_page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_target_page_id_pages_id_fk" FOREIGN KEY ("target_page_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_photo_id_files_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_thumbnail_photo_id_files_id_fk" FOREIGN KEY ("thumbnail_photo_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_import_jobs" ADD CONSTRAINT "recipe_import_jobs_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_import_jobs" ADD CONSTRAINT "recipe_import_jobs_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_import_jobs" ADD CONSTRAINT "recipe_import_jobs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_steps" ADD CONSTRAINT "recipe_steps_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_steps" ADD CONSTRAINT "recipe_steps_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_source_image_storage_id_files_id_fk" FOREIGN KEY ("source_image_storage_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_completions" ADD CONSTRAINT "routine_completions_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_completions" ADD CONSTRAINT "routine_completions_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_completions" ADD CONSTRAINT "routine_completions_completed_by_users_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_current_family_id_families_id_fk" FOREIGN KEY ("current_family_id") REFERENCES "public"."families"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "api_keys_key_hash_unique" ON "api_keys" USING btree ("key_hash");--> statement-breakpoint
CREATE INDEX "api_keys_family_id_idx" ON "api_keys" USING btree ("family_id");--> statement-breakpoint
CREATE UNIQUE INDEX "content_translations_identity_unique" ON "content_translations" USING btree ("family_id","entity_type","entity_id","field","target_locale");--> statement-breakpoint
CREATE INDEX "content_translations_family_locale_status_idx" ON "content_translations" USING btree ("family_id","target_locale","status");--> statement-breakpoint
CREATE INDEX "content_translations_status_lease_expires_at_idx" ON "content_translations" USING btree ("status","lease_expires_at");--> statement-breakpoint
CREATE INDEX "deletion_requests_user_id_idx" ON "deletion_requests" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "families_invite_token_unique" ON "families" USING btree ("invite_token");--> statement-breakpoint
CREATE INDEX "families_owner_user_id_idx" ON "families" USING btree ("owner_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "family_members_family_user_unique" ON "family_members" USING btree ("family_id","user_id");--> statement-breakpoint
CREATE INDEX "family_members_user_id_idx" ON "family_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "files_key_unique" ON "files" USING btree ("key");--> statement-breakpoint
CREATE INDEX "files_family_id_idx" ON "files" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "grocery_items_family_status_created_at_idx" ON "grocery_items" USING btree ("family_id","status","created_at");--> statement-breakpoint
CREATE INDEX "grocery_items_family_status_bought_at_idx" ON "grocery_items" USING btree ("family_id","status","bought_at");--> statement-breakpoint
CREATE INDEX "links_source_page_id_idx" ON "links" USING btree ("source_page_id");--> statement-breakpoint
CREATE INDEX "links_family_target_title_idx" ON "links" USING btree ("family_id","target_title");--> statement-breakpoint
CREATE UNIQUE INDEX "pages_family_slug_unique" ON "pages" USING btree ("family_id","slug");--> statement-breakpoint
CREATE INDEX "pages_family_title_idx" ON "pages" USING btree ("family_id","title");--> statement-breakpoint
CREATE INDEX "pages_family_type_updated_at_idx" ON "pages" USING btree ("family_id","type","updated_at");--> statement-breakpoint
CREATE INDEX "pages_family_type_pinned_idx" ON "pages" USING btree ("family_id","type","pinned_to_today");--> statement-breakpoint
CREATE INDEX "recipe_import_jobs_family_id_idx" ON "recipe_import_jobs" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "recipe_import_jobs_family_created_at_idx" ON "recipe_import_jobs" USING btree ("family_id","created_at");--> statement-breakpoint
CREATE INDEX "recipe_import_jobs_status_created_at_idx" ON "recipe_import_jobs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "recipe_import_jobs_status_lease_expires_at_idx" ON "recipe_import_jobs" USING btree ("status","lease_expires_at");--> statement-breakpoint
CREATE INDEX "recipe_import_jobs_family_normalized_source_url_idx" ON "recipe_import_jobs" USING btree ("family_id","normalized_source_url");--> statement-breakpoint
CREATE INDEX "recipe_ingredients_family_id_idx" ON "recipe_ingredients" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "recipe_ingredients_recipe_sort_order_idx" ON "recipe_ingredients" USING btree ("recipe_id","sort_order");--> statement-breakpoint
CREATE INDEX "recipe_steps_family_id_idx" ON "recipe_steps" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "recipe_steps_recipe_sort_order_idx" ON "recipe_steps" USING btree ("recipe_id","sort_order");--> statement-breakpoint
CREATE INDEX "recipes_family_id_idx" ON "recipes" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "recipes_family_status_updated_at_idx" ON "recipes" USING btree ("family_id","status","updated_at");--> statement-breakpoint
CREATE INDEX "recipes_family_normalized_source_url_idx" ON "recipes" USING btree ("family_id","normalized_source_url");--> statement-breakpoint
CREATE UNIQUE INDEX "routine_completions_routine_date_unique" ON "routine_completions" USING btree ("routine_id","date");--> statement-breakpoint
CREATE INDEX "routine_completions_family_date_idx" ON "routine_completions" USING btree ("family_id","date");--> statement-breakpoint
CREATE INDEX "routines_family_active_frequency_idx" ON "routines" USING btree ("family_id","is_active","frequency");--> statement-breakpoint
CREATE INDEX "tasks_family_status_due_date_idx" ON "tasks" USING btree ("family_id","status","due_date");--> statement-breakpoint
CREATE INDEX "tasks_family_status_completed_at_idx" ON "tasks" USING btree ("family_id","status","completed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_profiles_user_id_unique" ON "user_profiles" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_profiles_username_unique" ON "user_profiles" USING btree ("username");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "users_legacy_id_unique" ON "users" USING btree ("legacy_id");