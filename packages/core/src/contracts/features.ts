import { z } from 'zod';

/** Parts of the app that are switched on person by person. */
export const FEATURES = ['mealPlans', 'liveTalk'] as const;
export const featureSchema = z.enum(FEATURES);
export type Feature = z.infer<typeof featureSchema>;
