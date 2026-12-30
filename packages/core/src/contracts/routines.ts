import { z } from 'zod';
import { idSchema, linkedTextSchema } from './common.js';
import {
  calendarDateSchema,
  reminderSchema,
  routineFrequencySchema,
  timeOfDaySchema,
} from './today.js';

/**
 * Routine + completion request/response contracts. The read model is shared
 * with `/sync` so the Today aggregate and the schedules screen cannot drift.
 */

export { routineFrequencySchema, routineSchema } from './today.js';
export type { Routine, RoutineFrequency } from './today.js';

export const routineListQuerySchema = z.object({
  /**
   * `true` (default) lists active routines and is available to every member.
   * `false` lists every routine, including inactive ones, and is admin/owner
   * only (`listAll`).
   */
  active: z
    .enum(['true', 'false', '1', '0'])
    .transform((value) => value === 'true' || value === '1')
    .optional(),
});

export type RoutineListQuery = z.infer<typeof routineListQuerySchema>;

const routineTitleSchema = linkedTextSchema(200).min(1);
const routineDescriptionSchema = linkedTextSchema(4000).nullable().optional();

const dayOfWeekSchema = z.number().int().min(0).max(6);

const routineCreateFields = {
  title: routineTitleSchema,
  description: routineDescriptionSchema,
  frequency: routineFrequencySchema,
  /** One day, from clients that know only one. `daysOfWeek` wins over it. */
  dayOfWeek: dayOfWeekSchema.nullable().optional(),
  daysOfWeek: z.array(dayOfWeekSchema).min(1).max(7).nullable().optional(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  pageId: idSchema.nullable().optional(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
  assigneeId: idSchema.nullable().optional(),
  timeOfDay: timeOfDaySchema.nullable().optional(),
  /** Needs a time and a person; without them there is none. */
  reminder: reminderSchema.nullable().optional(),
};

/**
 * Body for `POST /routines`. Weekly routines require `daysOfWeek` (0 = Sunday)
 * and monthly routines require `dayOfMonth`; services re-check the merged
 * schedule so PATCH can change frequency without silently keeping a stale day.
 */
export const createRoutineSchema = z
  .object(routineCreateFields)
  .superRefine((value, ctx) => {
    if (value.frequency === 'weekly' && value.daysOfWeek == null && value.dayOfWeek == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['daysOfWeek'],
        message: 'daysOfWeek is required for weekly routines',
      });
    }
    if (value.frequency === 'monthly' && value.dayOfMonth == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['dayOfMonth'],
        message: 'dayOfMonth is required for monthly routines',
      });
    }
  });

export type CreateRoutineInput = z.infer<typeof createRoutineSchema>;

export const updateRoutineSchema = z
  .object(routineCreateFields)
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'At least one field is required',
  );

export type UpdateRoutineInput = z.infer<typeof updateRoutineSchema>;

/** `GET /routine-completions?routineId=&date=` */
export const routineCompletionQuerySchema = z.object({
  routineId: idSchema,
  date: calendarDateSchema,
});

export type RoutineCompletionQuery = z.infer<typeof routineCompletionQuerySchema>;

/** `POST /routines/:id/completions/toggle` */
export const toggleRoutineCompletionSchema = z.object({
  date: calendarDateSchema,
});

export type ToggleRoutineCompletionInput = z.infer<
  typeof toggleRoutineCompletionSchema
>;

export const routineCompletionStateSchema = z.object({
  isDone: z.boolean(),
});

export type RoutineCompletionState = z.infer<
  typeof routineCompletionStateSchema
>;
