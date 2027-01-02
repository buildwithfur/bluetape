import { z } from 'zod';
import { idSchema, unixMsSchema } from './common.js';

/**
 * Recipe + recipe-import contracts shared by web, Expo, and the API.
 *
 * The read model mirrors the Postgres `recipes` / `recipe_ingredients` /
 * `recipe_steps` / `recipe_import_jobs` tables (camelCase DTOs). Source
 * metadata (`sourceUrl`, `normalizedSourceUrl`, `sourceType`, `sourceDomain`,
 * `sourceName`, `sourceImageUrl`, `sourceImageStorageId`, `sourceLanguage`) is
 * read-only for clients and always retained from the original import.
 */

// ─── Enums ──────────────────────────────────────────────────────────

export const RECIPE_SOURCE_TYPES = [
  'tiktok',
  'instagram',
  'youtube',
  'website',
] as const;

export const recipeSourceTypeSchema = z.enum(RECIPE_SOURCE_TYPES);
export type RecipeSourceType = z.infer<typeof recipeSourceTypeSchema>;

export const recipeStatusSchema = z.enum(['draft', 'published']);
export type RecipeStatus = z.infer<typeof recipeStatusSchema>;

export const RECIPE_IMPORT_STATUSES = [
  'queued',
  'processing',
  'needs_review',
  'failed',
  'published',
] as const;

export const recipeImportStatusSchema = z.enum(RECIPE_IMPORT_STATUSES);
export type RecipeImportStatus = z.infer<typeof recipeImportStatusSchema>;

export const RECIPE_IMPORT_STAGES = [
  'queued',
  'reading_source',
  'reading_caption',
  'transcribing',
  'extracting_recipe',
  'needs_review',
  'failed',
  'published',
] as const;

export const recipeImportStageSchema = z.enum(RECIPE_IMPORT_STAGES);
export type RecipeImportStage = z.infer<typeof recipeImportStageSchema>;

// ─── Limits ─────────────────────────────────────────────────────────

/** Shared caps; the API enforces them again in the service layer. */
export const RECIPE_LIMITS = {
  title: 200,
  sectionName: 100,
  ingredients: 100,
  steps: 100,
  ingredientLength: 500,
  stepLength: 4000,
  notes: 20_000,
  sourceUrl: 2048,
} as const;

// ─── Recipe DTOs ────────────────────────────────────────────────────

export const recipeIngredientSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  recipeId: idSchema,
  section: z.string().nullable(),
  text: z.string(),
  sourceLocale: z.string().nullable(),
  sortOrder: z.number().int(),
});

export type RecipeIngredient = z.infer<typeof recipeIngredientSchema>;

export const recipeStepSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  recipeId: idSchema,
  section: z.string().nullable(),
  text: z.string(),
  sourceLocale: z.string().nullable(),
  sortOrder: z.number().int(),
});

export type RecipeStep = z.infer<typeof recipeStepSchema>;

export const recipeSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  title: z.string(),
  titleLocale: z.string().nullable(),
  status: recipeStatusSchema,
  sourceUrl: z.string(),
  normalizedSourceUrl: z.string(),
  sourceType: recipeSourceTypeSchema,
  sourceDomain: z.string(),
  sourceName: z.string().nullable(),
  /** Original provider URL; a read fallback when no stored image exists. */
  sourceImageUrl: z.string().nullable(),
  /** File/storage ID for the imported thumbnail (served by the files routes). */
  sourceImageStorageId: idSchema.nullable(),
  sourceLanguage: z.string().nullable(),
  notes: z.string().nullable(),
  notesLocale: z.string().nullable(),
  ingredientCount: z.number().int(),
  stepCount: z.number().int(),
  createdBy: idSchema.nullable(),
  updatedBy: idSchema.nullable(),
  createdAt: unixMsSchema,
  updatedAt: unixMsSchema,
  reviewedAt: unixMsSchema.nullable(),
  manuallyEditedAt: unixMsSchema.nullable(),
});

export type Recipe = z.infer<typeof recipeSchema>;

/** A review-editor section: plain text rows, no IDs. */
export const recipeSectionInputSchema = z.object({
  name: z.string().max(RECIPE_LIMITS.sectionName),
  ingredients: z.array(z.string().max(RECIPE_LIMITS.ingredientLength)),
  steps: z.array(z.string().max(RECIPE_LIMITS.stepLength)),
});

export type RecipeSectionInput = z.infer<typeof recipeSectionInputSchema>;

/** A persisted section grouped from ingredient/step rows. */
export const recipeSectionSchema = z.object({
  name: z.string(),
  ingredients: z.array(recipeIngredientSchema),
  steps: z.array(recipeStepSchema),
});

export type RecipeSection = z.infer<typeof recipeSectionSchema>;

/** The recipe as its source wrote it. Kept from the import; edits never change it. */
export const recipeOriginalSchema = z.object({
  locale: z.string().max(35),
  title: z.string().min(1).max(RECIPE_LIMITS.title),
  ingredients: z
    .array(z.string().min(1).max(RECIPE_LIMITS.ingredientLength))
    .min(1)
    .max(RECIPE_LIMITS.ingredients),
  steps: z
    .array(z.string().min(1).max(RECIPE_LIMITS.stepLength))
    .min(1)
    .max(RECIPE_LIMITS.steps),
});

export type RecipeOriginal = z.infer<typeof recipeOriginalSchema>;

/** `GET /recipes/:id` */
export const recipeDetailSchema = z.object({
  recipe: recipeSchema,
  /** Null when the import was not translated, or is older than this field. */
  original: recipeOriginalSchema.nullable(),
  ingredients: z.array(recipeIngredientSchema),
  steps: z.array(recipeStepSchema),
  sections: z.array(recipeSectionSchema),
  canManage: z.boolean(),
});

export type RecipeDetail = z.infer<typeof recipeDetailSchema>;

// ─── Import job DTOs ────────────────────────────────────────────────

export const recipeImportJobSchema = z.object({
  id: idSchema,
  familyId: idSchema,
  recipeId: idSchema,
  sourceUrl: z.string(),
  normalizedSourceUrl: z.string(),
  sourceType: recipeSourceTypeSchema,
  sourceDomain: z.string(),
  targetLocale: z.string().nullable(),
  pipelineVersion: z.number().int().nullable(),
  createdBy: idSchema.nullable(),
  status: recipeImportStatusSchema,
  stage: recipeImportStageSchema,
  attemptCount: z.number().int(),
  lastErrorCode: z.string().nullable(),
  lastErrorMessage: z.string().nullable(),
  createdAt: unixMsSchema,
  updatedAt: unixMsSchema,
});

export type RecipeImportJob = z.infer<typeof recipeImportJobSchema>;

/** One row of `GET /recipe-imports`. */
export const recipeImportRowSchema = recipeImportJobSchema.extend({
  /** Empty until the recipe has been read. */
  title: z.string(),
});

export type RecipeImportRow = z.infer<typeof recipeImportRowSchema>;

/**
 * `GET /recipe-imports/:id` — everything the review editor needs. Lease
 * columns are intentionally absent: worker callback tokens never reach clients.
 */
export const recipeImportDetailSchema = z.object({
  job: recipeImportJobSchema,
  recipe: recipeSchema,
  sections: z.array(recipeSectionSchema),
});

export type RecipeImportDetail = z.infer<typeof recipeImportDetailSchema>;

/** `GET /recipes/:id/imports` alias. */
export const recipeImportsForRecipeSchema = z.object({
  jobs: z.array(recipeImportJobSchema),
});

export type RecipeImportsForRecipe = z.infer<typeof recipeImportsForRecipeSchema>;

// ─── Requests ───────────────────────────────────────────────────────

const recipeTitleSchema = z.string().trim().min(1).max(RECIPE_LIMITS.title);
const recipeNotesSchema = z
  .string()
  .max(RECIPE_LIMITS.notes)
  .nullable()
  .optional();

/**
 * `POST /recipe-imports` — the URL is shape-checked here and normalized by the
 * service (`api/src/lib/recipe-url.ts`), which reports a 400 for non-http(s),
 * credentialed, or unparseable URLs.
 */
export const createRecipeImportSchema = z.object({
  url: z.string().trim().min(1).max(RECIPE_LIMITS.sourceUrl),
});

export type CreateRecipeImportInput = z.infer<typeof createRecipeImportSchema>;

/**
 * Result of `POST /recipe-imports`: a fresh import, or the existing published
 * recipe when the same normalized URL has already been imported.
 */
export const createRecipeImportResultSchema = z.object({
  kind: z.enum(['import', 'recipe']),
  recipeId: idSchema,
  jobId: idSchema.nullable(),
});

export type CreateRecipeImportResult = z.infer<
  typeof createRecipeImportResultSchema
>;

/** `POST /recipe-imports/:id/publish` */
export const publishRecipeImportSchema = z.object({
  title: recipeTitleSchema,
  sections: z.array(recipeSectionInputSchema),
  notes: recipeNotesSchema,
});

export type PublishRecipeImportInput = z.infer<
  typeof publishRecipeImportSchema
>;

/** `PATCH /recipes/:id` — partial; provided sections replace every child row. */
export const updateRecipeSchema = z
  .object({
    title: recipeTitleSchema.optional(),
    sections: z.array(recipeSectionInputSchema).optional(),
    notes: recipeNotesSchema,
  })
  .refine(
    (value) => value.title !== undefined || value.sections !== undefined || value.notes !== undefined,
    'At least one field is required',
  );

export type UpdateRecipeInput = z.infer<typeof updateRecipeSchema>;
