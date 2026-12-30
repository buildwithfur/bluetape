import { z } from 'zod';

/** A 24-hour `HH:MM` wall-clock time in the family's time zone. */
export const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected a 24-hour HH:MM time');
export type TimeOfDay = z.infer<typeof timeOfDaySchema>;
