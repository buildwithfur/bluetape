import { z } from 'zod';
import { idSchema } from './common.js';

/**
 * User-content translation cache contracts.
 *
 * Server derives the family and (by default) the target locale from the
 * authenticated caller's active profile; clients only send field references.
 * Authored source remains the permanent source of truth, so every result is
 * advisory and safe to discard.
 */

/** Content locales the provider prompt is validated for. */
export const TRANSLATION_TARGET_LOCALES = ['en', 'my', 'id'] as const;

export type TranslationTargetLocale =
  (typeof TRANSLATION_TARGET_LOCALES)[number];

export const translationTargetLocaleSchema = z.enum(
  TRANSLATION_TARGET_LOCALES,
);

export const translationEntityTypeSchema = z.enum([
  'task',
  'routine',
  'page',
  'groceryItem',
  'recipe',
  'recipeIngredient',
  'recipeStep',
]);

export type TranslationEntityType = z.infer<
  typeof translationEntityTypeSchema
>;

/**
 * Discriminated field reference. The union mirrors the Convex
 * `translationFieldRefValidator` and the registered source fields.
 */
export const translationFieldRefSchema = z.discriminatedUnion('entityType', [
  z.object({
    entityType: z.literal('task'),
    entityId: idSchema,
    field: z.enum(['title', 'note']),
  }),
  z.object({
    entityType: z.literal('routine'),
    entityId: idSchema,
    field: z.enum(['title', 'description']),
  }),
  z.object({
    entityType: z.literal('page'),
    entityId: idSchema,
    field: z.enum(['title', 'content', 'location']),
  }),
  z.object({
    entityType: z.literal('groceryItem'),
    entityId: idSchema,
    field: z.literal('name'),
  }),
  z.object({
    entityType: z.literal('recipe'),
    entityId: idSchema,
    field: z.enum(['title', 'notes']),
  }),
  z.object({
    entityType: z.literal('recipeIngredient'),
    entityId: idSchema,
    field: z.literal('text'),
  }),
  z.object({
    entityType: z.literal('recipeStep'),
    entityId: idSchema,
    field: z.literal('text'),
  }),
]);

export type TranslationFieldRef = z.infer<typeof translationFieldRefSchema>;

/** A route may request up to three provider batches at once. */
export const MAX_TRANSLATION_FIELDS = 120;

const fieldsSchema = z
  .array(translationFieldRefSchema)
  .min(1)
  .max(MAX_TRANSLATION_FIELDS)
  .refine(
    (fields) =>
      new Set(
        fields.map(
          (field) => `${field.entityType}:${field.entityId}:${field.field}`,
        ),
      ).size === fields.length,
    'Translation fields must be unique',
  );

export const translationReadRequestSchema = z.object({
  fields: fieldsSchema,
  targetLocale: translationTargetLocaleSchema.optional(),
});

export type TranslationReadRequest = z.infer<
  typeof translationReadRequestSchema
>;

/** Fields sent in one request are translated before it answers, up to this many. */
export const TRANSLATION_BATCH = 8;

export const translationRequestSchema = translationReadRequestSchema.extend({
  /** The person picked this language, so their automatic setting doesn't matter. */
  asked: z.boolean().optional(),
});

export type TranslationRequest = z.infer<typeof translationRequestSchema>;

export const translationFieldStateSchema = z.enum([
  'missing',
  'ready',
  'failed',
  'source_is_target',
]);

export type TranslationFieldState = z.infer<
  typeof translationFieldStateSchema
>;

export const translationFieldResultSchema = z.object({
  entityType: translationEntityTypeSchema,
  entityId: idSchema,
  field: z.enum([
    'title',
    'note',
    'description',
    'content',
    'location',
    'name',
    'notes',
    'text',
  ]),
  state: translationFieldStateSchema,
  translatedText: z.string().optional(),
  retryAfter: z.number().int().nonnegative().optional(),
});

export type TranslationFieldResult = z.infer<
  typeof translationFieldResultSchema
>;

export const translationReadResponseSchema = z.object({
  /** False when the caller's `autoTranslateEnabled` gate is off. */
  enabled: z.boolean(),
  results: z.array(translationFieldResultSchema),
});

export type TranslationReadResponse = z.infer<
  typeof translationReadResponseSchema
>;

export const translationRequestResponseSchema = z.object({
  /** False when the caller's `autoTranslateEnabled` gate is off. */
  enabled: z.boolean(),
  /** Refs for which this call inserted or renewed a pending job. */
  accepted: z.array(translationFieldRefSchema),
});

export type TranslationRequestResponse = z.infer<
  typeof translationRequestResponseSchema
>;

export const translationActivityCountsSchema = z.object({
  pending: z.number().int().nonnegative(),
  ready: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  sourceIsTarget: z.number().int().nonnegative(),
});

export type TranslationActivityCounts = z.infer<
  typeof translationActivityCountsSchema
>;

/**
 * Polling-friendly activity aggregate. `pending` stays a boolean for the
 * existing `useTranslationActivity` hook; `counts` exposes the raw totals.
 */
export const translationActivityResponseSchema = z.object({
  enabled: z.boolean(),
  pending: z.boolean(),
  counts: translationActivityCountsSchema,
});

export type TranslationActivityResponse = z.infer<
  typeof translationActivityResponseSchema
>;

export const translationActivityQuerySchema = z.object({
  targetLocale: translationTargetLocaleSchema.optional(),
});

export type TranslationActivityQuery = z.infer<
  typeof translationActivityQuerySchema
>;
