import { z } from 'zod';
import {
  familyRoleWithOwnerSchema,
  idSchema,
  sgDateSchema,
  unixMsSchema,
} from './common.js';
import { featureSchema } from './features.js';
import { profileSchema } from './profile.js';
import { timeOfDaySchema } from './time.js';
import type { TalkInvitation } from './talk.js';

/**
 * Read-only Today surface: the `/sync` aggregate, the "upcoming" list, and
 * family-scoped search. Shapes mirror the Postgres read models (camelCase,
 * nulls instead of Convex `undefined`) so clients can share one set of types.
 */

// ─── Enums ──────────────────────────────────────────────────────────

export const routineFrequencySchema = z.enum(['daily', 'weekdays', 'weekly', 'monthly']);
export type RoutineFrequency = z.infer<typeof routineFrequencySchema>;

export { timeOfDaySchema };
export type { TimeOfDay } from './time.js';

/**
 * What happens at `timeOfDay` on the phone of the person who does it.
 * `urgent` is an alarm that also rings in their quiet hours.
 */
export const reminderSchema = z.enum(['notification', 'alarm', 'urgent']);
export type Reminder = z.infer<typeof reminderSchema>;

export const taskStatusSchema = z.enum(['pending', 'done']);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const pageTypeSchema = z.enum(['item', 'rule']);
export type PageType = z.infer<typeof pageTypeSchema>;

export const groceryItemStatusSchema = z.enum(['pending', 'bought']);
export type GroceryItemStatus = z.infer<typeof groceryItemStatusSchema>;

// ─── Read models ────────────────────────────────────────────────────

export const routineSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  title: z.string(),
  titleLocale: z.string().nullable(),
  description: z.string().nullable(),
  descriptionLocale: z.string().nullable(),
  frequency: routineFrequencySchema,
  /** The first of `daysOfWeek`, for clients that know only one day. */
  dayOfWeek: z.number().int().nullable(),
  /** The days a weekly routine falls on, 0 = Sunday, in order. */
  daysOfWeek: z.array(z.number().int()).nullable(),
  dayOfMonth: z.number().int().nullable(),
  pageId: idSchema.nullable(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  createdBy: idSchema.nullable(),
  /** The family member who does it; null when it is anyone's. */
  assigneeId: idSchema.nullable(),
  /** Null means any time that day. */
  timeOfDay: timeOfDaySchema.nullable(),
  /** Null means none. */
  reminder: reminderSchema.nullable(),
});

export type Routine = z.infer<typeof routineSchema>;

/** A routine plus its completion state for the requested date. */
export const syncRoutineSchema = routineSchema.extend({
  isDone: z.boolean(),
  completedBy: idSchema.nullable(),
});

export type SyncRoutine = z.infer<typeof syncRoutineSchema>;

export const taskSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  title: z.string(),
  titleLocale: z.string().nullable(),
  note: z.string().nullable(),
  noteLocale: z.string().nullable(),
  status: taskStatusSchema,
  dueDate: sgDateSchema.nullable(),
  /** The family member who does it; null when it is anyone's. */
  assigneeId: idSchema.nullable(),
  /** Null means any time that day. */
  timeOfDay: timeOfDaySchema.nullable(),
  /** Null means none. */
  reminder: reminderSchema.nullable(),
  createdBy: idSchema.nullable(),
  completedAt: unixMsSchema.nullable(),
  createdAt: unixMsSchema,
});

export type Task = z.infer<typeof taskSchema>;

export const pageSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  title: z.string(),
  titleLocale: z.string().nullable(),
  slug: z.string(),
  type: pageTypeSchema,
  content: z.string(),
  contentLocale: z.string().nullable(),
  location: z.string().nullable(),
  locationLocale: z.string().nullable(),
  photoId: idSchema.nullable(),
  thumbnailPhotoId: idSchema.nullable(),
  pinnedToToday: z.boolean().nullable(),
  createdBy: idSchema.nullable(),
  /** Null when it isn't known. */
  createdAt: unixMsSchema.nullable(),
  updatedBy: idSchema.nullable(),
  updatedAt: unixMsSchema,
});

export type Page = z.infer<typeof pageSchema>;

export const groceryItemSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  name: z.string(),
  nameLocale: z.string().nullable(),
  count: z.number().int().nullable(),
  /** Legacy free-text quantity kept for migrated rows. */
  quantity: z.string().nullable(),
  status: groceryItemStatusSchema,
  addedBy: idSchema.nullable(),
  boughtAt: unixMsSchema.nullable(),
  boughtBy: idSchema.nullable(),
  createdAt: unixMsSchema,
});

export type GroceryItem = z.infer<typeof groceryItemSchema>;

export const routineCompletionSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  routineId: idSchema,
  date: sgDateSchema,
  completedBy: idSchema.nullable(),
});

export type RoutineCompletion = z.infer<typeof routineCompletionSchema>;

/** The active family as seen by `/sync`; `role` is derived, never stored. */
export const syncFamilySchema = z.object({
  id: idSchema,
  name: z.string().min(1),
});

export type SyncFamily = z.infer<typeof syncFamilySchema>;

// ─── /sync ──────────────────────────────────────────────────────────

export const syncResponseSchema = z.object({
  date: sgDateSchema,
  profile: profileSchema,
  family: syncFamilySchema,
  role: familyRoleWithOwnerSchema,
  /** Switched on for this person. */
  features: z.array(featureSchema),
  routines: z.array(syncRoutineSchema),
  tasks: z.array(taskSchema),
  completions: z.array(routineCompletionSchema),
  pinnedRules: z.array(pageSchema),
  shopping: z.array(groceryItemSchema),
});

export type SyncResponse = z.infer<typeof syncResponseSchema> & {
  /** Someone is talking to the caller live. */
  talk: TalkInvitation | null;
};

const booleanQuerySchema = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const isRealCalendarDate = (value: string): boolean => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
};

/** A `YYYY-MM-DD` string that exists on the calendar (rejects 2026-02-31). */
export const calendarDateSchema = sgDateSchema.refine(
  isRealCalendarDate,
  'Expected a real YYYY-MM-DD calendar date',
);

export const syncQuerySchema = z.object({
  /**
   * The day being viewed. Defaults to the current Singapore date; clients
   * normally send their own client-computed "today".
   */
  date: calendarDateSchema.optional(),
  /**
   * The real current Singapore date, used for "completed today" and
   * "bought today" windows. Defaults to `date`.
   */
  currentDate: calendarDateSchema.optional(),
  /**
   * Whether undated and overdue pending tasks belong on this day. Clients set
   * this only for the actual Today view; the default keeps them off.
   */
  includeUndated: booleanQuerySchema.optional(),
});

export type SyncQuery = z.infer<typeof syncQuerySchema>;

// ─── /today/upcoming ────────────────────────────────────────────────

export const upcomingRoutineSchema = z.object({
  kind: z.literal('routine'),
  date: calendarDateSchema,
  routineId: idSchema,
  title: z.string(),
  frequency: routineFrequencySchema,
  /** The first of `daysOfWeek`, for clients that know only one day. */
  dayOfWeek: z.number().int().nullable(),
  /** The days a weekly routine falls on, 0 = Sunday, in order. */
  daysOfWeek: z.array(z.number().int()).nullable(),
  dayOfMonth: z.number().int().nullable(),
  pageId: idSchema.nullable(),
  sortOrder: z.number().int(),
});

export type UpcomingRoutine = z.infer<typeof upcomingRoutineSchema>;

export const upcomingTaskSchema = z.object({
  kind: z.literal('task'),
  date: calendarDateSchema,
  taskId: idSchema,
  title: z.string(),
  createdBy: idSchema.nullable(),
});

export type UpcomingTask = z.infer<typeof upcomingTaskSchema>;

export const upcomingItemSchema = z.discriminatedUnion('kind', [
  upcomingRoutineSchema,
  upcomingTaskSchema,
]);

export type UpcomingItem = z.infer<typeof upcomingItemSchema>;

/** `GET /today/upcoming` returns a bare, date-sorted array. */
export const upcomingResponseSchema = z.array(upcomingItemSchema);

export type UpcomingResponse = z.infer<typeof upcomingResponseSchema>;

export const upcomingQuerySchema = z.object({
  /** Next occurrences are strictly after this date (default: SG today). */
  afterDate: calendarDateSchema.optional(),
});

export type UpcomingQuery = z.infer<typeof upcomingQuerySchema>;

// ─── /search ────────────────────────────────────────────────────────

export const recipeSearchResultSchema = z.object({
  id: idSchema,
  title: z.string(),
  status: z.enum(['draft', 'published']),
  sourceDomain: z.string(),
  sourceName: z.string().nullable(),
  sourceImageStorageId: idSchema.nullable(),
  sourceImageUrl: z.string().nullable(),
  ingredientCount: z.number().int(),
  stepCount: z.number().int(),
  updatedAt: unixMsSchema,
});

export type RecipeSearchResult = z.infer<typeof recipeSearchResultSchema>;

export const searchResponseSchema = z.object({
  query: z.string(),
  items: z.array(pageSchema),
  rules: z.array(pageSchema),
  recipes: z.array(recipeSearchResultSchema),
  tasks: z.array(taskSchema),
  routines: z.array(routineSchema),
});

export type SearchResponse = z.infer<typeof searchResponseSchema>;

export const searchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Search query cannot be empty')
    .max(200, 'Search query is too long'),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;
