import { z } from 'zod';
import { idSchema, linkedTextSchema } from './common.js';
import { calendarDateSchema, reminderSchema, taskStatusSchema, timeOfDaySchema } from './today.js';

/**
 * One-off task request/response contracts. Task read models are shared with
 * `/sync`; everything set when creating a task can be changed later
 * (admin/owner).
 */

export { taskSchema, taskStatusSchema } from './today.js';
export type { Task, TaskStatus } from './today.js';

export const taskScopeSchema = z.enum(['today', 'upcoming', 'all']);

export type TaskScope = z.infer<typeof taskScopeSchema>;

/**
 * `GET /tasks?status=&scope=&date=`
 *
 * - `scope=today` matches pending/done rows due on `date` plus undated rows.
 * - `scope=upcoming` matches rows due after `date`.
 * - `scope=all` (default) applies no date filter.
 */
export const taskListQuerySchema = z.object({
  status: taskStatusSchema.optional(),
  scope: taskScopeSchema.optional(),
  date: calendarDateSchema.optional(),
});

export type TaskListQuery = z.infer<typeof taskListQuerySchema>;

const taskNoteSchema = linkedTextSchema(4000);

export const createTaskSchema = z.object({
  title: linkedTextSchema(200).min(1),
  note: taskNoteSchema.nullable().optional(),
  dueDate: calendarDateSchema.nullable().optional(),
  assigneeId: idSchema.nullable().optional(),
  timeOfDay: timeOfDaySchema.nullable().optional(),
  /** Needs a time and a person; without them there is none. */
  reminder: reminderSchema.nullable().optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

/** Only admins and owners may edit. */
export const updateTaskDetailsSchema = z
  .object({
    title: linkedTextSchema(200).min(1).optional(),
    note: taskNoteSchema.nullable().optional(),
    dueDate: calendarDateSchema.nullable().optional(),
    assigneeId: idSchema.nullable().optional(),
    timeOfDay: timeOfDaySchema.nullable().optional(),
    reminder: reminderSchema.nullable().optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'At least one field is required',
  );

export type UpdateTaskDetailsInput = z.infer<typeof updateTaskDetailsSchema>;
