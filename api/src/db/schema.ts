import type { QuietHours } from '@bluetape/core/contracts/profile';
import type { RecipeOriginal } from '@bluetape/core/contracts/recipes';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/**
 * Postgres schema for the Bluetape API (Railway + Postgres).
 *
 * Conventions (v1 plan §4.1):
 * - Convex document IDs are preserved verbatim as `TEXT PRIMARY KEY`s, so
 *   foreign keys, `[[wiki link]]` targets, and R2 object keys stay valid.
 * - Instants are Unix milliseconds (`BIGINT`); calendar dates are `TEXT`
 *   `YYYY-MM-DD` computed in Asia/Singapore by the caller.
 * - Booleans are native Postgres `BOOLEAN` (the Convex 0/1 values are
 *   converted during import).
 * - Author columns are nullable with `ON DELETE SET NULL` so account
 *   deletion can anonymize content to "Former member" without deleting the
 *   household's history.
 * - There are no auth-provider tables here: identity is owned by Clerk (or
 *   better-auth) and `users.id` is that external auth user ID.
 * - `secrets` is intentionally absent; configuration lives in env vars.
 */

const ms = (name: string) => bigint(name, { mode: 'number' });

// ─── Identity + families ────────────────────────────────────────────

export const users = pgTable(
  'users',
  {
    /** External auth user ID (Clerk `user_…` / better-auth `user.id`). */
    id: text('id').primaryKey(),
    email: text('email'),
    name: text('name'),
    /** Pre-migration Convex `users._id`, kept for audit and redirects. */
    legacyId: text('legacy_id'),
    createdAt: ms('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('users_email_unique').on(table.email),
    uniqueIndex('users_legacy_id_unique').on(table.legacyId),
  ],
);

export const families = pgTable(
  'families',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    ownerUserId: text('owner_user_id')
      .notNull()
      .references(() => users.id),
    inviteToken: text('invite_token').notNull(),
    createdAt: ms('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('families_invite_token_unique').on(table.inviteToken),
    index('families_owner_user_id_idx').on(table.ownerUserId),
  ],
);

export const familyMembers = pgTable(
  'family_members',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    displayName: text('display_name').notNull(),
    joinedAt: ms('joined_at').notNull(),
    invitedBy: text('invited_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    /**
     * Added by name and not here yet. `user_id` is then a `users` row that
     * nobody can sign in as, and joining hands this row to the real person.
     */
    waiting: boolean('waiting').notNull().default(false),
    /** It is known that this member is none of the people waiting. */
    settled: boolean('settled').notNull().default(false),
    /** Alarms ignore their quiet hours and ring again until done. */
    alwaysRings: boolean('always_rings').notNull().default(false),
  },
  (table) => [
    uniqueIndex('family_members_family_user_unique').on(
      table.familyId,
      table.userId,
    ),
    index('family_members_user_id_idx').on(table.userId),
    check(
      'family_members_role_check',
      sql`${table.role} in ('admin', 'user')`,
    ),
    check(
      'family_members_waiting_check',
      sql`not ${table.waiting} or ${table.role} = 'user'`,
    ),
  ],
);

/**
 * Links that let one waiting person in. Only a hash is kept, so showing a link
 * again makes another one; each of a person's links works until one is used.
 */
export const personInvites = pgTable(
  'person_invites',
  {
    tokenHash: text('token_hash').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    memberId: text('member_id')
      .notNull()
      .references(() => familyMembers.id, { onDelete: 'cascade' }),
    createdAt: ms('created_at').notNull(),
  },
  (table) => [index('person_invites_member_id_idx').on(table.memberId)],
);

// ─── Files (R2 object metadata) ─────────────────────────────────────

/**
 * Metadata for an R2 object. `id` is the Convex storage ID and doubles as the
 * R2 key, so migrated photo references need no rewriting.
 */
export const files = pgTable(
  'files',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    uploadedBy: text('uploaded_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    contentType: text('content_type').notNull(),
    size: bigint('size', { mode: 'number' }).notNull(),
    status: text('status').notNull().default('ready'),
    createdAt: ms('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('files_key_unique').on(table.key),
    index('files_family_id_idx').on(table.familyId),
    check('files_status_check', sql`${table.status} in ('pending', 'ready')`),
  ],
);

/**
 * Object metadata for an image the recipe worker uploaded before it knows the
 * import job (and therefore the family). `/recipe-worker/complete` promotes
 * the row into `files` with the job's family; `files` itself stays NOT NULL on
 * `family_id`, so the worker cannot create unowned file rows directly.
 */
export const pendingFiles = pgTable(
  'pending_files',
  {
    id: text('id').primaryKey(),
    contentType: text('content_type').notNull(),
    size: bigint('size', { mode: 'number' }).notNull(),
    createdAt: ms('created_at').notNull(),
  },
  (table) => [index('pending_files_created_at_idx').on(table.createdAt)],
);

// ─── Wiki pages + links ─────────────────────────────────────────────

export const pages = pgTable(
  'pages',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    titleLocale: text('title_locale'),
    slug: text('slug').notNull(),
    type: text('type').notNull(),
    content: text('content').notNull(),
    contentLocale: text('content_locale'),
    location: text('location'),
    locationLocale: text('location_locale'),
    photoId: text('photo_id').references(() => files.id, {
      onDelete: 'set null',
    }),
    thumbnailPhotoId: text('thumbnail_photo_id').references(() => files.id, {
      onDelete: 'set null',
    }),
    pinnedToToday: boolean('pinned_to_today'),
    createdBy: text('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    /** Null when it isn't known: pages from before this was kept. */
    createdAt: ms('created_at'),
    updatedBy: text('updated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    updatedAt: ms('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('pages_family_slug_unique').on(table.familyId, table.slug),
    index('pages_family_title_idx').on(table.familyId, table.title),
    index('pages_family_type_updated_at_idx').on(
      table.familyId,
      table.type,
      table.updatedAt,
    ),
    index('pages_family_type_pinned_idx').on(
      table.familyId,
      table.type,
      table.pinnedToToday,
    ),
    check('pages_type_check', sql`${table.type} in ('item', 'rule')`),
  ],
);

export const links = pgTable(
  'links',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    sourcePageId: text('source_page_id')
      .notNull()
      .references(() => pages.id, { onDelete: 'cascade' }),
    targetTitle: text('target_title').notNull(),
    targetPageId: text('target_page_id').references(() => pages.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    index('links_source_page_id_idx').on(table.sourcePageId),
    index('links_family_target_title_idx').on(
      table.familyId,
      table.targetTitle,
    ),
  ],
);

// ─── Routines + completions ─────────────────────────────────────────

export const routines = pgTable(
  'routines',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    titleLocale: text('title_locale'),
    description: text('description'),
    descriptionLocale: text('description_locale'),
    frequency: text('frequency').notNull(),
    /** First of `daysOfWeek`; the release before several days reads only this. */
    dayOfWeek: integer('day_of_week'),
    daysOfWeek: integer('days_of_week').array(),
    dayOfMonth: integer('day_of_month'),
    pageId: text('page_id').references(() => pages.id, {
      onDelete: 'set null',
    }),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: text('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    assigneeId: text('assignee_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    timeOfDay: text('time_of_day'),
    /** `notification`, `alarm` or `urgent`; null means none. */
    reminder: text('reminder'),
    /** Who it is from: the last person to change when or for whom it goes off. */
    reminderBy: text('reminder_by').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    index('routines_family_active_frequency_idx').on(
      table.familyId,
      table.isActive,
      table.frequency,
    ),
    check(
      'routines_reminder_check',
      sql`${table.reminder} in ('notification', 'alarm', 'urgent')`,
    ),
    check(
      'routines_frequency_check',
      sql`${table.frequency} in ('daily', 'weekdays', 'weekly', 'monthly')`,
    ),
  ],
);

export const routineCompletions = pgTable(
  'routine_completions',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    routineId: text('routine_id')
      .notNull()
      .references(() => routines.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    completedBy: text('completed_by').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    uniqueIndex('routine_completions_routine_date_unique').on(
      table.routineId,
      table.date,
    ),
    index('routine_completions_family_date_idx').on(
      table.familyId,
      table.date,
    ),
  ],
);

// ─── One-off tasks ──────────────────────────────────────────────────

export const tasks = pgTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    titleLocale: text('title_locale'),
    note: text('note'),
    noteLocale: text('note_locale'),
    status: text('status').notNull(),
    dueDate: text('due_date'),
    assigneeId: text('assignee_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    timeOfDay: text('time_of_day'),
    /** `notification`, `alarm` or `urgent`; null means none. */
    reminder: text('reminder'),
    /** Who it is from: the last person to change when or for whom it goes off. */
    reminderBy: text('reminder_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdBy: text('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    completedAt: ms('completed_at'),
    createdAt: ms('created_at').notNull(),
  },
  (table) => [
    index('tasks_family_status_due_date_idx').on(
      table.familyId,
      table.status,
      table.dueDate,
    ),
    index('tasks_family_status_completed_at_idx').on(
      table.familyId,
      table.status,
      table.completedAt,
    ),
    check(
      'tasks_reminder_check',
      sql`${table.reminder} in ('notification', 'alarm', 'urgent')`,
    ),
    check('tasks_status_check', sql`${table.status} in ('pending', 'done')`),
  ],
);

// ─── Alarms ─────────────────────────────────────────────────────────

/** A phone someone is signed in on. */
export const phones = pgTable(
  'phones',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 of the key the phone made; the key itself is never stored. */
    keyHash: text('key_hash').notNull(),
    platform: text('platform').notNull(),
    /** Null while notifications are off, or once the push service says it is gone. */
    pushToken: text('push_token'),
    rings: boolean('rings').notNull(),
    updatedAt: ms('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('phones_key_hash_unique').on(table.keyHash),
    uniqueIndex('phones_push_token_unique').on(table.pushToken),
    index('phones_user_id_idx').on(table.userId),
    check('phones_platform_check', sql`${table.platform} in ('ios', 'android')`),
  ],
);

/**
 * One time a reminder goes off for one person. Kept after its work or family
 * is gone, so that the phones holding it can still be told.
 */
export const alarms = pgTable(
  'alarms',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id').references(() => families.id, {
      onDelete: 'set null',
    }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    routineId: text('routine_id').references(() => routines.id, {
      onDelete: 'set null',
    }),
    date: text('date').notNull(),
    title: text('title').notNull(),
    /** `notification` when it falls in quiet hours, or that is all that was asked. */
    kind: text('kind').notNull(),
    ringAt: ms('ring_at').notNull(),
    again: boolean('again').notNull(),
    setBy: text('set_by').references(() => users.id, { onDelete: 'set null' }),
    state: text('state').notNull().default('on'),
    /** Goes up with every change a phone has to hear of. */
    revision: integer('revision').notNull().default(1),
    createdAt: ms('created_at').notNull(),
    doneAt: ms('done_at'),
    /** When the notification at `ringAt` went out, so it goes only once. */
    notifiedAt: ms('notified_at'),
    /** When the family heard it was not done, and that it was. */
    toldMissedAt: ms('told_missed_at'),
    toldDoneAt: ms('told_done_at'),
  },
  (table) => [
    uniqueIndex('alarms_task_unique').on(table.taskId, table.date, table.userId),
    uniqueIndex('alarms_routine_unique').on(table.routineId, table.date, table.userId),
    index('alarms_ring_at_idx').on(table.ringAt),
    index('alarms_family_id_idx').on(table.familyId),
    index('alarms_user_id_idx').on(table.userId),
    check('alarms_kind_check', sql`${table.kind} in ('notification', 'alarm')`),
    check('alarms_state_check', sql`${table.state} in ('on', 'done', 'off')`),
  ],
);

/** Which revision of an alarm a phone was sent, and which it says it holds. */
export const alarmDeliveries = pgTable(
  'alarm_deliveries',
  {
    alarmId: text('alarm_id')
      .notNull()
      .references(() => alarms.id, { onDelete: 'cascade' }),
    phoneId: text('phone_id')
      .notNull()
      .references(() => phones.id, { onDelete: 'cascade' }),
    sentRevision: integer('sent_revision').notNull().default(0),
    sentAt: ms('sent_at'),
    heldRevision: integer('held_revision').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.alarmId, table.phoneId] })],
);

/** What a phone says happened. */
export const alarmEvents = pgTable(
  'alarm_events',
  {
    /** Made on the phone, so that sending it twice counts once. */
    id: text('id').primaryKey(),
    alarmId: text('alarm_id')
      .notNull()
      .references(() => alarms.id, { onDelete: 'cascade' }),
    event: text('event').notNull(),
    at: ms('at').notNull(),
  },
  (table) => [index('alarm_events_alarm_id_idx').on(table.alarmId)],
);

// ─── Recipes + imports ──────────────────────────────────────────────

export const recipes = pgTable(
  'recipes',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    titleLocale: text('title_locale'),
    status: text('status').notNull(),
    sourceUrl: text('source_url').notNull(),
    normalizedSourceUrl: text('normalized_source_url').notNull(),
    sourceType: text('source_type').notNull(),
    sourceDomain: text('source_domain').notNull(),
    sourceName: text('source_name'),
    sourceImageUrl: text('source_image_url'),
    sourceImageStorageId: text('source_image_storage_id').references(
      () => files.id,
      { onDelete: 'set null' },
    ),
    sourceLanguage: text('source_language'),
    original: jsonb('original').$type<RecipeOriginal>(),
    notes: text('notes'),
    notesLocale: text('notes_locale'),
    searchText: text('search_text').notNull(),
    ingredientCount: integer('ingredient_count').notNull(),
    stepCount: integer('step_count').notNull(),
    createdBy: text('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    updatedBy: text('updated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: ms('created_at').notNull(),
    updatedAt: ms('updated_at').notNull(),
    reviewedAt: ms('reviewed_at'),
    manuallyEditedAt: ms('manually_edited_at'),
  },
  (table) => [
    index('recipes_family_id_idx').on(table.familyId),
    index('recipes_family_status_updated_at_idx').on(
      table.familyId,
      table.status,
      table.updatedAt,
    ),
    index('recipes_family_normalized_source_url_idx').on(
      table.familyId,
      table.normalizedSourceUrl,
    ),
    check('recipes_status_check', sql`${table.status} in ('draft', 'published')`),
    check(
      'recipes_source_type_check',
      sql`${table.sourceType} in ('tiktok', 'instagram', 'youtube', 'website')`,
    ),
  ],
);

export const recipeIngredients = pgTable(
  'recipe_ingredients',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    section: text('section'),
    text: text('text').notNull(),
    sourceLocale: text('source_locale'),
    sortOrder: integer('sort_order').notNull(),
  },
  (table) => [
    index('recipe_ingredients_family_id_idx').on(table.familyId),
    index('recipe_ingredients_recipe_sort_order_idx').on(
      table.recipeId,
      table.sortOrder,
    ),
  ],
);

export const recipeSteps = pgTable(
  'recipe_steps',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    section: text('section'),
    text: text('text').notNull(),
    sourceLocale: text('source_locale'),
    sortOrder: integer('sort_order').notNull(),
  },
  (table) => [
    index('recipe_steps_family_id_idx').on(table.familyId),
    index('recipe_steps_recipe_sort_order_idx').on(
      table.recipeId,
      table.sortOrder,
    ),
  ],
);

export const recipeImportJobs = pgTable(
  'recipe_import_jobs',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    sourceUrl: text('source_url').notNull(),
    normalizedSourceUrl: text('normalized_source_url').notNull(),
    sourceType: text('source_type').notNull(),
    sourceDomain: text('source_domain').notNull(),
    targetLocale: text('target_locale'),
    pipelineVersion: integer('pipeline_version'),
    createdBy: text('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull(),
    stage: text('stage').notNull(),
    attemptCount: integer('attempt_count').notNull().default(0),
    leaseToken: text('lease_token'),
    leaseExpiresAt: ms('lease_expires_at'),
    lastErrorCode: text('last_error_code'),
    lastErrorMessage: text('last_error_message'),
    createdAt: ms('created_at').notNull(),
    updatedAt: ms('updated_at').notNull(),
  },
  (table) => [
    index('recipe_import_jobs_family_id_idx').on(table.familyId),
    index('recipe_import_jobs_family_created_at_idx').on(
      table.familyId,
      table.createdAt,
    ),
    index('recipe_import_jobs_status_created_at_idx').on(
      table.status,
      table.createdAt,
    ),
    index('recipe_import_jobs_status_lease_expires_at_idx').on(
      table.status,
      table.leaseExpiresAt,
    ),
    index('recipe_import_jobs_family_normalized_source_url_idx').on(
      table.familyId,
      table.normalizedSourceUrl,
    ),
    check(
      'recipe_import_jobs_status_check',
      sql`${table.status} in ('queued', 'processing', 'needs_review', 'failed', 'published')`,
    ),
    check(
      'recipe_import_jobs_stage_check',
      sql`${table.stage} in ('queued', 'reading_source', 'reading_caption', 'transcribing', 'extracting_recipe', 'needs_review', 'failed', 'published')`,
    ),
  ],
);

// ─── Shopping ───────────────────────────────────────────────────────

export const groceryItems = pgTable(
  'grocery_items',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    nameLocale: text('name_locale'),
    count: integer('count'),
    /** Legacy free-text quantity kept for migrated rows; new writes use count. */
    quantity: text('quantity'),
    status: text('status').notNull(),
    addedBy: text('added_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    boughtAt: ms('bought_at'),
    boughtBy: text('bought_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: ms('created_at').notNull(),
  },
  (table) => [
    index('grocery_items_family_status_created_at_idx').on(
      table.familyId,
      table.status,
      table.createdAt,
    ),
    index('grocery_items_family_status_bought_at_idx').on(
      table.familyId,
      table.status,
      table.boughtAt,
    ),
    check(
      'grocery_items_status_check',
      sql`${table.status} in ('pending', 'bought')`,
    ),
  ],
);

/** The family's own photo of something to buy, by the thing itself, not by list row. */
export const itemPhotos = pgTable(
  'item_photos',
  {
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    /** `itemKey` of the name. */
    item: text('item').notNull(),
    photoId: text('photo_id')
      .notNull()
      .references(() => files.id, { onDelete: 'cascade' }),
    thumbnailPhotoId: text('thumbnail_photo_id').references(() => files.id, {
      onDelete: 'set null',
    }),
    updatedBy: text('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: ms('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.item] })],
);

/**
 * What a family changed about what it keeps at home. Without a row, the things in
 * `STARTER_PANTRY` are at home and nothing else is.
 */
export const pantryItems = pgTable(
  'pantry_items',
  {
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    /** `itemKey` of the name. */
    item: text('item').notNull(),
    name: text('name').notNull(),
    nameLocale: text('name_locale'),
    atHome: boolean('at_home').notNull(),
    updatedAt: ms('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.item] })],
);

// ─── Meal plan ──────────────────────────────────────────────────────

/** A dish on a date. Together these rows are the meal plan. */
export const plannedDishes = pgTable(
  'planned_dishes',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    meal: text('meal').notNull(),
    name: text('name').notNull(),
    nameLocale: text('name_locale'),
    recipeId: text('recipe_id').references(() => recipes.id, {
      onDelete: 'set null',
    }),
    /** Used only while no recipe is linked; a recipe has its own list. */
    ingredients: text('ingredients').array().notNull().default([]),
    createdBy: text('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: ms('created_at').notNull(),
  },
  (table) => [
    index('planned_dishes_family_date_idx').on(table.familyId, table.date),
    index('planned_dishes_recipe_id_idx').on(table.recipeId),
    check(
      'planned_dishes_meal_check',
      sql`${table.meal} in ('breakfast', 'lunch', 'dinner', 'snacks')`,
    ),
  ],
);

// ─── Profiles + translations ────────────────────────────────────────

export const userProfiles = pgTable(
  'user_profiles',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    locale: text('locale').notNull().default('en'),
    timezone: text('timezone').notNull().default('Asia/Singapore'),
    currentFamilyId: text('current_family_id').references(() => families.id, {
      onDelete: 'set null',
    }),
    autoTranslateEnabled: boolean('auto_translate_enabled')
      .notNull()
      .default(false),
    /** When the person allowed AI; null while they have not. */
    aiConsentAt: ms('ai_consent_at'),
    /** The permission screen they allowed it on (`AI_CONSENT`). */
    aiConsentVersion: integer('ai_consent_version'),
    /** When the age rule was confirmed, by them or by whoever made their login. */
    ageConfirmedAt: ms('age_confirmed_at'),
    /** Null means none. */
    quietHours: jsonb('quiet_hours').$type<QuietHours>(),
    /** Present only for accounts that sign in with username/password. */
    username: text('username'),
    /** The family that made this login. Only its admins may reset the password. */
    loginFamilyId: text('login_family_id').references(() => families.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    uniqueIndex('user_profiles_user_id_unique').on(table.userId),
    uniqueIndex('user_profiles_username_unique').on(table.username),
  ],
);

/**
 * On-demand translation cache. The four-state Convex union is flattened into
 * `status` plus nullable result/error columns.
 */
export const contentTranslations = pgTable(
  'content_translations',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    field: text('field').notNull(),
    targetLocale: text('target_locale').notNull(),
    sourceHash: text('source_hash').notNull(),
    generation: bigint('generation', { mode: 'number' }).notNull().default(0),
    status: text('status').notNull(),
    detectedSourceLocale: text('detected_source_locale'),
    normalizedSource: text('normalized_source'),
    translatedText: text('translated_text'),
    provider: text('provider'),
    model: text('model'),
    errorCode: text('error_code'),
    retryAfter: ms('retry_after'),
    leaseExpiresAt: ms('lease_expires_at'),
    updatedAt: ms('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('content_translations_identity_unique').on(
      table.familyId,
      table.entityType,
      table.entityId,
      table.field,
      table.targetLocale,
    ),
    index('content_translations_family_locale_status_idx').on(
      table.familyId,
      table.targetLocale,
      table.status,
    ),
    index('content_translations_status_lease_expires_at_idx').on(
      table.status,
      table.leaseExpiresAt,
    ),
    check(
      'content_translations_entity_type_check',
      sql`${table.entityType} in ('task', 'routine', 'page', 'groceryItem', 'recipe', 'recipeIngredient', 'recipeStep')`,
    ),
    check(
      'content_translations_field_check',
      sql`${table.field} in ('title', 'note', 'description', 'content', 'location', 'name', 'notes', 'text')`,
    ),
    check(
      'content_translations_status_check',
      sql`${table.status} in ('pending', 'ready', 'source_is_target', 'failed')`,
    ),
  ],
);

// ─── API keys ───────────────────────────────────────────────────────

export const apiKeys = pgTable(
  'api_keys',
  {
    id: text('id').primaryKey(),
    /** SHA-256 of the secret; the plaintext is never stored. */
    keyHash: text('key_hash').notNull(),
    keyPrefix: text('key_prefix'),
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    label: text('label'),
    createdBy: text('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: ms('created_at').notNull(),
    revokedAt: ms('revoked_at'),
  },
  (table) => [
    uniqueIndex('api_keys_key_hash_unique').on(table.keyHash),
    index('api_keys_family_id_idx').on(table.familyId),
  ],
);

// ─── Live talk ──────────────────────────────────────────────────────

/** How long each family has listened in a month. What was said is never stored. */
export const talkUsage = pgTable(
  'talk_usage',
  {
    familyId: text('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    /** `YYYY-MM`, in Singapore. */
    month: text('month').notNull(),
    seconds: integer('seconds').notNull(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.month] })],
);

// ─── Account deletion audit ─────────────────────────────────────────

/**
 * Optional audit trail for account deletion. `user_id` deliberately has no FK:
 * the row must outlive the deleted user row.
 */
export const deletionRequests = pgTable(
  'deletion_requests',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    requestedAt: ms('requested_at').notNull(),
    completedAt: ms('completed_at'),
  },
  (table) => [index('deletion_requests_user_id_idx').on(table.userId)],
);
