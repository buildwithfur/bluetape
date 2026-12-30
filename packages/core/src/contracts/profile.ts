import { z } from 'zod';
import { idSchema } from './common.js';
import { timeOfDaySchema } from './time.js';

/**
 * App-level user settings. Roles are per-family and live in `family_members`,
 * never here.
 */

/**
 * Which AI permission screen a person said yes to. Raise it when what is sent,
 * or who receives it, changes: earlier answers stop counting and people are
 * asked again. 1 named Google and DeepInfra.
 */
export const AI_CONSENT = {
  /** Lets OpenRouter choose who gets the text. */
  text: 2,
  /** Adds the words said in live talk. */
  talk: 3,
  /** Adds the voice itself, for families whose live talk listens online. */
  voice: 4,
} as const;

/** The permission live talk needs, by where it listens. */
export const talkConsent = (listensOnline: boolean): number =>
  listensOnline ? AI_CONSENT.voice : AI_CONSENT.talk;

/**
 * When alarms from others arrive as an ordinary notification. An end before the
 * start runs past midnight, and belongs to the day it starts on.
 */
export const quietHoursSchema = z
  .object({
    start: timeOfDaySchema,
    end: timeOfDaySchema,
    /** 0 = Sunday. */
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  })
  .refine(({ start, end }) => start !== end, 'Quiet hours need a start and an end');

export type QuietHours = z.infer<typeof quietHoursSchema>;

export const profileSchema = z.object({
  id: idSchema,
  userId: idSchema,
  displayName: z.string().min(1),
  locale: z.string().min(1),
  timezone: z.string().min(1),
  currentFamilyId: idSchema.nullable(),
  autoTranslateEnabled: z.boolean(),
  /** Whether text they use AI on may go to an outside AI provider. */
  aiConsent: z.boolean(),
  /** The permission screen their yes was given on (`AI_CONSENT`); null without one. */
  aiConsentVersion: z.number().int().nullable(),
  /** Whether they, or whoever made their login, confirmed the age rule. */
  ageConfirmed: z.boolean(),
  username: z.string().nullable(),
  /** Null means none. */
  quietHours: quietHoursSchema.nullable(),
});

export type Profile = z.infer<typeof profileSchema>;

const displayNameSchema = z.string().trim().min(1).max(100);
// Locales and IANA timezones are validated as non-empty strings, not enums:
// the supported set changes with client translations, and the server should
// not reject a valid locale it has not shipped yet.
const localeSchema = z.string().trim().min(1).max(35);
const timezoneSchema = z.string().trim().min(1).max(64);

export const createProfileSchema = z.object({
  displayName: displayNameSchema,
  locale: localeSchema.optional(),
  timezone: timezoneSchema.optional(),
});

export type CreateProfileInput = z.infer<typeof createProfileSchema>;

export const ensureProfileSchema = z.object({
  displayName: displayNameSchema.optional(),
  locale: localeSchema.optional(),
  timezone: timezoneSchema.optional(),
  ageConfirmed: z.literal(true).optional(),
});

export type EnsureProfileInput = z.infer<typeof ensureProfileSchema>;

export const updateProfileSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    locale: localeSchema.optional(),
    timezone: timezoneSchema.optional(),
    aiConsent: z.boolean().optional(),
    quietHours: quietHoursSchema.nullable().optional(),
    /** The screen a yes was given on. Apps from before it was sent showed the first. */
    aiConsentVersion: z.number().int().min(1).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one profile field must be provided',
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
