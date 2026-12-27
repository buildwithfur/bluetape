import { z } from 'zod';
import { idSchema } from './common.js';
import { calendarDateSchema, taskStatusSchema, timeOfDaySchema } from './today.js';

/**
 * One-off task request/response contracts. Task read models are shared with
 * `/sync`; due dates stay fixed after creation; title, note, person and
 * time are editable (admin/owner).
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

export const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  dueDate: calendarDateSchema.nullable().optional(),
  assigneeId: idSchema.nullable().optional(),
  timeOfDay: timeOfDaySchema.nullable().optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

/** Title, note, person and time are editable, and only by admins/owners. */
export const updateTaskDetailsSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    note: z.string().max(4000).nullable().optional(),
    assigneeId: idSchema.nullable().optional(),
    timeOfDay: timeOfDaySchema.nullable().optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'At least one field is required',
  );

export type UpdateTaskDetailsInput = z.infer<typeof updateTaskDetailsSchema>;
