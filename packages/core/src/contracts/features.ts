import { z } from 'zod';

/** Parts of the app that are switched on for some people or families. */
export const FEATURES = [
  'mealPlans',
  'liveTalk',
  /** Live talk sends the sound to a speech service. Without it, the phone turns speech into text. */
  'onlineListening',
] as const;
export const featureSchema = z.enum(FEATURES);
export type Feature = z.infer<typeof featureSchema>;
