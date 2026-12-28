import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import type {
  CreateRecipeImportResult,
  PublishRecipeImportInput,
  Recipe,
  RecipeDetail,
  RecipeImportDetail,
  RecipeImportJob,
  RecipeImportRow,
  RecipeImportsForRecipe,
  RecipeIngredient,
  RecipeSection,
  RecipeSectionInput,
  RecipeStep,
  UpdateRecipeInput,
} from '@bluetape/core/contracts/recipes';
import { RECIPE_LIMITS } from '@bluetape/core/contracts/recipes';
import type { Database } from '../db/client.js';
import {
  contentTranslations,
  recipeImportJobs,
  recipeIngredients,
  recipes,
  recipeSteps,
} from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import { normalizeRecipeSource } from '../lib/recipe-url.js';
import {
  assertFamily,
  requireAiConsent,
  type AiConsent,
  requireMember,
  requireProfile,
  type MemberContext,
} from './permissions.js';

/**
 * Recipes + recipe imports.
 *
 * Behaviour mirrors `convex/recipes.ts`: every member may import and read
 * published recipes; only the importer, a family admin, or the owner may edit,
 * publish, retry, or delete. The family always comes from the caller's active
 * profile; no service accepts a `familyId` from a request.
 */

type RecipeRow = typeof recipes.$inferSelect;
type RecipeIngredientRow = typeof recipeIngredients.$inferSelect;
type RecipeStepRow = typeof recipeSteps.$inferSelect;
type RecipeImportJobRow = typeof recipeImportJobs.$inferSelect;

/** Drizzle client surface shared by `db` and a transaction handle. */
type DbExecutor = Pick<
  Database,
  'select' | 'insert' | 'update' | 'delete'
>;

/**
 * Cache/identity version of the extraction pipeline. A draft imported with an
 * older version is re-queued when the same URL is imported again.
 */
export const CURRENT_RECIPE_PIPELINE_VERSION = 5;

const RECIPE_LIST_LIMIT = 100;
const IMPORT_LIST_LIMIT = 50;

// ─── Worker dispatch ────────────────────────────────────────────────

export interface RecipeWorkerConfig {
  url: string;
  secret: string;
}

/**
 * Resolves the worker dispatch target. Missing configuration is not an error:
 * the job stays `queued` (the cron/L5 sweeper can pick it up later) and the
 * import request still succeeds.
 */
export function recipeWorkerFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): RecipeWorkerConfig | null {
  const url = env.RECIPE_WORKER_URL?.trim().replace(/\/+$/, '');
  const secret = env.RECIPE_WORKER_SECRET?.trim();
  if (!url || !secret || !/^https?:\/\//i.test(url)) return null;
  return { url, secret };
}

/**
 * Fire-and-forget wake-up call to the Railway recipe worker. Node has no
 * `ctx.waitUntil`, so failures are logged and never fail the request; the job
 * row is the durable queue entry. Only the job ID is sent — the worker claims
 * the job through the authenticated callback contract.
 */
export function dispatchRecipeJob(
  jobId: string,
  worker: RecipeWorkerConfig | null,
): void {
  if (!worker) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        msg: 'recipe_dispatch_skipped',
        reason: 'recipe_worker_not_configured',
        jobId,
      }),
    );
    return;
  }

  let pending: Promise<Response>;
  try {
    pending = fetch(`${worker.url}/jobs/recipe`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${worker.secret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jobId }),
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'recipe_dispatch_failed',
        jobId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return;
  }

  void pending
    .then((response) => {
      if (!response.ok) {
        console.error(
          JSON.stringify({
            level: 'error',
            msg: 'recipe_dispatch_failed',
            jobId,
            status: response.status,
          }),
        );
      }
    })
    .catch((error: unknown) => {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'recipe_dispatch_failed',
          jobId,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    });
}

// ─── Active family + permissions ────────────────────────────────────

interface RecipeAccess extends AiConsent {
  userId: string;
  familyId: string;
  member: MemberContext;
  locale: string;
}

async function requireActiveFamily(
  db: Database,
  userId: string,
): Promise<RecipeAccess> {
  const profile = await requireProfile(db, userId);
  const familyId = profile.currentFamilyId;
  if (!familyId) {
    throw new AppError(404, 'not_found', 'No active family');
  }
  const member = await requireMember(db, familyId, userId);
  return {
    userId,
    familyId,
    member,
    locale: profile.locale,
    aiConsentAt: profile.aiConsentAt,
    aiConsentVersion: profile.aiConsentVersion,
  };
}

function canManage(
  recipe: Pick<RecipeRow, 'createdBy'>,
  member: MemberContext,
): boolean {
  return (
    recipe.createdBy === member.userId ||
    member.role === 'admin' ||
    member.role === 'owner'
  );
}

function assertCanManage(
  recipe: Pick<RecipeRow, 'createdBy'>,
  member: MemberContext,
): void {
  if (!canManage(recipe, member)) {
    throw new AppError(
      403,
      'forbidden',
      'Only the importer, a family admin, or the owner can change this recipe',
    );
  }
}

// ─── Row → DTO mappers ──────────────────────────────────────────────

function toRecipeDto(row: RecipeRow): Recipe {
  return {
    id: row.id,
    familyId: row.familyId,
    title: row.title,
    titleLocale: row.titleLocale,
    status: row.status as Recipe['status'],
    sourceUrl: row.sourceUrl,
    normalizedSourceUrl: row.normalizedSourceUrl,
    sourceType: row.sourceType as Recipe['sourceType'],
    sourceDomain: row.sourceDomain,
    sourceName: row.sourceName,
    sourceImageUrl: row.sourceImageUrl,
    sourceImageStorageId: row.sourceImageStorageId,
    sourceLanguage: row.sourceLanguage,
    notes: row.notes,
    notesLocale: row.notesLocale,
    ingredientCount: row.ingredientCount,
    stepCount: row.stepCount,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    reviewedAt: row.reviewedAt,
    manuallyEditedAt: row.manuallyEditedAt,
  };
}

function toIngredientDto(row: RecipeIngredientRow): RecipeIngredient {
  return {
    id: row.id,
    familyId: row.familyId,
    recipeId: row.recipeId,
    section: row.section,
    text: row.text,
    sourceLocale: row.sourceLocale,
    sortOrder: row.sortOrder,
  };
}

function toStepDto(row: RecipeStepRow): RecipeStep {
  return {
    id: row.id,
    familyId: row.familyId,
    recipeId: row.recipeId,
    section: row.section,
    text: row.text,
    sourceLocale: row.sourceLocale,
    sortOrder: row.sortOrder,
  };
}

/** Lease columns are deliberately not exposed; only the worker sees them. */
function toJobDto(row: RecipeImportJobRow): RecipeImportJob {
  return {
    id: row.id,
    familyId: row.familyId,
    recipeId: row.recipeId,
    sourceUrl: row.sourceUrl,
    normalizedSourceUrl: row.normalizedSourceUrl,
    sourceType: row.sourceType as RecipeImportJob['sourceType'],
    sourceDomain: row.sourceDomain,
    targetLocale: row.targetLocale,
    pipelineVersion: row.pipelineVersion,
    createdBy: row.createdBy,
    status: row.status as RecipeImportJob['status'],
    stage: row.stage as RecipeImportJob['stage'],
    attemptCount: row.attemptCount,
    lastErrorCode: row.lastErrorCode,
    lastErrorMessage: row.lastErrorMessage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// ─── Loading + child rows ───────────────────────────────────────────

async function loadRecipeRow(
  db: Database,
  recipeId: string,
): Promise<RecipeRow> {
  const [row] = await db
    .select()
    .from(recipes)
    .where(eq(recipes.id, recipeId))
    .limit(1);
  if (!row) {
    throw new AppError(404, 'not_found', 'Recipe not found');
  }
  return row;
}

async function loadJobRow(
  db: Database,
  jobId: string,
): Promise<RecipeImportJobRow> {
  const [row] = await db
    .select()
    .from(recipeImportJobs)
    .where(eq(recipeImportJobs.id, jobId))
    .limit(1);
  if (!row) {
    throw new AppError(404, 'not_found', 'Recipe import not found');
  }
  return row;
}

interface RecipeChildren {
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  sections: RecipeSection[];
}

/**
 * Groups persisted rows into review sections in insertion order (ingredient
 * rows first, then step-only sections), matching the Convex read model.
 */
async function childrenFor(
  executor: DbExecutor,
  recipeId: string,
): Promise<RecipeChildren> {
  const ingredientRows = await executor
    .select()
    .from(recipeIngredients)
    .where(eq(recipeIngredients.recipeId, recipeId))
    .orderBy(asc(recipeIngredients.sortOrder));
  const stepRows = await executor
    .select()
    .from(recipeSteps)
    .where(eq(recipeSteps.recipeId, recipeId))
    .orderBy(asc(recipeSteps.sortOrder));

  const ingredients = ingredientRows.map(toIngredientDto);
  const steps = stepRows.map(toStepDto);
  const names = [
    ...new Set(
      [...ingredientRows, ...stepRows].map((row) => row.section ?? ''),
    ),
  ];

  return {
    ingredients,
    steps,
    sections: names.map((name) => ({
      name,
      ingredients: ingredients.filter(
        (ingredient) => (ingredient.section ?? '') === name,
      ),
      steps: steps.filter((step) => (step.section ?? '') === name),
    })),
  };
}

async function buildDetail(
  db: Database,
  recipe: RecipeRow,
  member: MemberContext,
): Promise<RecipeDetail> {
  const children = await childrenFor(db, recipe.id);
  return {
    recipe: toRecipeDto(recipe),
    original: recipe.original,
    ...children,
    canManage: canManage(recipe, member),
  };
}

// ─── Input cleaning ─────────────────────────────────────────────────

function cleanTitle(value: string): string {
  const title = value.trim();
  if (!title) {
    throw new AppError(400, 'bad_request', 'Recipe title is required');
  }
  if (title.length > RECIPE_LIMITS.title) {
    throw new AppError(400, 'bad_request', 'Recipe title is too long');
  }
  return title;
}

function cleanItems(
  values: string[],
  kind: 'ingredient' | 'step',
): string[] {
  const items = values.map((value) => value.trim()).filter(Boolean);
  if (items.length === 0) {
    throw new AppError(400, 'bad_request', `Add at least one ${kind}`);
  }
  if (items.length > RECIPE_LIMITS[kind === 'ingredient' ? 'ingredients' : 'steps']) {
    throw new AppError(400, 'bad_request', `Too many ${kind}s`);
  }
  const maxLength =
    kind === 'ingredient'
      ? RECIPE_LIMITS.ingredientLength
      : RECIPE_LIMITS.stepLength;
  if (items.some((item) => item.length > maxLength)) {
    throw new AppError(400, 'bad_request', `A ${kind} is too long`);
  }
  return items;
}

/**
 * Trims rows, drops blank ones, enforces unique section names and the same
 * ingredient/step caps as the Convex mutation. At least one ingredient and one
 * step must survive.
 */
function cleanSections(sections: RecipeSectionInput[]): RecipeSectionInput[] {
  const names = new Set<string>();
  const cleaned: RecipeSectionInput[] = [];

  for (const section of sections) {
    const name = section.name.trim();
    if (name.length > RECIPE_LIMITS.sectionName) {
      throw new AppError(400, 'bad_request', 'Recipe section name is too long');
    }
    if (name) {
      const key = name.toLocaleLowerCase();
      if (names.has(key)) {
        throw new AppError(
          400,
          'bad_request',
          'Recipe section names must be unique',
        );
      }
      names.add(key);
    }

    const ingredients =
      section.ingredients.length > 0
        ? cleanItems(section.ingredients, 'ingredient')
        : [];
    const steps =
      section.steps.length > 0 ? cleanItems(section.steps, 'step') : [];

    if (name || ingredients.length || steps.length) {
      cleaned.push({ name, ingredients, steps });
    }
  }

  const ingredientCount = cleaned.reduce(
    (total, section) => total + section.ingredients.length,
    0,
  );
  const stepCount = cleaned.reduce(
    (total, section) => total + section.steps.length,
    0,
  );

  if (ingredientCount === 0) {
    throw new AppError(400, 'bad_request', 'Add at least one ingredient');
  }
  if (stepCount === 0) {
    throw new AppError(400, 'bad_request', 'Add at least one step');
  }
  if (
    ingredientCount > RECIPE_LIMITS.ingredients ||
    stepCount > RECIPE_LIMITS.steps
  ) {
    throw new AppError(400, 'bad_request', 'Recipe has too many rows');
  }

  return cleaned;
}

function flattenSections(sections: RecipeSectionInput[]): {
  ingredients: string[];
  steps: string[];
} {
  return {
    ingredients: sections.flatMap((section) => section.ingredients),
    steps: sections.flatMap((section) => section.steps),
  };
}

function searchTextFor(
  title: string,
  ingredients: string[],
  notes: string | null,
): string {
  return `${title}\n${ingredients.join('\n')}\n${notes ?? ''}`.toLowerCase();
}

// ─── Child replacement + translation cache ──────────────────────────

async function deleteTranslations(
  executor: DbExecutor,
  familyId: string,
  entityType: 'recipe' | 'recipeIngredient' | 'recipeStep',
  entityIds: string[],
): Promise<void> {
  if (entityIds.length === 0) return;
  await executor
    .delete(contentTranslations)
    .where(
      and(
        eq(contentTranslations.familyId, familyId),
        eq(contentTranslations.entityType, entityType),
        inArray(contentTranslations.entityId, entityIds),
      ),
    );
}

/**
 * Replaces every ingredient and step row for a recipe in one transaction. A
 * line the editor left alone keeps its language; `editorLocale` is for the rest.
 * Translation-cache rows for the removed children are invalidated so stale
 * text cannot be served for a deleted row.
 */
async function replaceChildren(
  executor: DbExecutor,
  recipe: Pick<RecipeRow, 'id' | 'familyId'>,
  sections: RecipeSectionInput[],
  editorLocale: string,
): Promise<{ ingredients: string[]; steps: string[] }> {
  const existing = await childrenFor(executor, recipe.id);

  await deleteTranslations(
    executor,
    recipe.familyId,
    'recipeIngredient',
    existing.ingredients.map((row) => row.id),
  );
  await deleteTranslations(
    executor,
    recipe.familyId,
    'recipeStep',
    existing.steps.map((row) => row.id),
  );

  await executor
    .delete(recipeIngredients)
    .where(eq(recipeIngredients.recipeId, recipe.id));
  await executor.delete(recipeSteps).where(eq(recipeSteps.recipeId, recipe.id));

  let ingredientSortOrder = 0;
  let stepSortOrder = 0;
  const ingredientRows: Array<typeof recipeIngredients.$inferInsert> = [];
  const stepRows: Array<typeof recipeSteps.$inferInsert> = [];
  const localeOf = (rows: Array<RecipeIngredient | RecipeStep>, text: string) =>
    rows.find((row) => row.text === text)?.sourceLocale ?? editorLocale;

  for (const section of sections) {
    for (const text of section.ingredients) {
      ingredientRows.push({
        id: randomUUID(),
        familyId: recipe.familyId,
        recipeId: recipe.id,
        section: section.name || null,
        text,
        sourceLocale: localeOf(existing.ingredients, text),
        sortOrder: ingredientSortOrder++,
      });
    }
    for (const text of section.steps) {
      stepRows.push({
        id: randomUUID(),
        familyId: recipe.familyId,
        recipeId: recipe.id,
        section: section.name || null,
        text,
        sourceLocale: localeOf(existing.steps, text),
        sortOrder: stepSortOrder++,
      });
    }
  }

  if (ingredientRows.length > 0) {
    await executor.insert(recipeIngredients).values(ingredientRows);
  }
  if (stepRows.length > 0) {
    await executor.insert(recipeSteps).values(stepRows);
  }

  return {
    ingredients: sections.flatMap((section) => section.ingredients),
    steps: sections.flatMap((section) => section.steps),
  };
}

// ─── Reads ──────────────────────────────────────────────────────────

/** Published recipes for the active family, newest edit first. */
export async function listRecipes(
  db: Database,
  userId: string,
): Promise<Recipe[]> {
  const { familyId } = await requireActiveFamily(db, userId);
  const rows = await db
    .select()
    .from(recipes)
    .where(and(eq(recipes.familyId, familyId), eq(recipes.status, 'published')))
    .orderBy(desc(recipes.updatedAt))
    .limit(RECIPE_LIST_LIMIT);
  return rows.map(toRecipeDto);
}

/**
 * By-ID read. A draft is visible only to its manager (importer/admin/owner);
 * everyone else — and every cross-family caller — gets a 404.
 */
export async function getRecipe(
  db: Database,
  userId: string,
  recipeId: string,
): Promise<RecipeDetail> {
  const access = await requireActiveFamily(db, userId);
  const recipe = await loadRecipeRow(db, recipeId);
  assertFamily(recipe.familyId, access.familyId);

  if (recipe.status !== 'published' && !canManage(recipe, access.member)) {
    throw new AppError(404, 'not_found', 'Recipe not found');
  }

  return buildDetail(db, recipe, access.member);
}

/**
 * Unfinished imports the caller may open, newest first: their own, or everyone's
 * for an admin or the owner.
 */
export async function listRecipeImports(
  db: Database,
  userId: string,
): Promise<RecipeImportRow[]> {
  const { familyId, member } = await requireActiveFamily(db, userId);
  const rows = await db
    .select({ job: recipeImportJobs, title: recipes.title })
    .from(recipeImportJobs)
    .innerJoin(recipes, eq(recipes.id, recipeImportJobs.recipeId))
    .where(
      and(
        eq(recipeImportJobs.familyId, familyId),
        ne(recipeImportJobs.status, 'published'),
        member.role === 'user' ? eq(recipeImportJobs.createdBy, userId) : undefined,
      ),
    )
    .orderBy(desc(recipeImportJobs.createdAt))
    .limit(IMPORT_LIST_LIMIT);

  return rows.map(({ job, title }) => ({ ...toJobDto(job), title }));
}

/** One import for the review editor: job + draft recipe + grouped sections. */
export async function getRecipeImport(
  db: Database,
  userId: string,
  jobId: string,
): Promise<RecipeImportDetail> {
  const access = await requireActiveFamily(db, userId);
  const job = await loadJobRow(db, jobId);
  assertFamily(job.familyId, access.familyId);

  const recipe = await loadRecipeRow(db, job.recipeId);
  assertFamily(recipe.familyId, access.familyId);
  assertCanManage(recipe, access.member);

  const { sections } = await childrenFor(db, recipe.id);
  return {
    job: toJobDto(job),
    recipe: toRecipeDto(recipe),
    sections,
  };
}

/** `GET /recipes/:id/imports` alias for the import history of one recipe. */
export async function listRecipeImportsForRecipe(
  db: Database,
  userId: string,
  recipeId: string,
): Promise<RecipeImportsForRecipe> {
  const access = await requireActiveFamily(db, userId);
  const recipe = await loadRecipeRow(db, recipeId);
  assertFamily(recipe.familyId, access.familyId);
  assertCanManage(recipe, access.member);

  const jobs = await db
    .select()
    .from(recipeImportJobs)
    .where(eq(recipeImportJobs.recipeId, recipe.id))
    .orderBy(desc(recipeImportJobs.createdAt));

  return { jobs: jobs.map(toJobDto) };
}

// ─── Create + retry + discard imports ───────────────────────────────

export interface CreateImportOutcome {
  result: CreateRecipeImportResult;
  created: boolean;
}

/**
 * Accepts a URL, creates the draft recipe + queued job atomically, then wakes
 * the worker. Re-importing a known URL returns the existing record instead of
 * creating a duplicate; a stale draft is re-queued with the caller's locale.
 */
export async function createRecipeImport(
  db: Database,
  userId: string,
  input: { url: string },
  worker: RecipeWorkerConfig | null,
): Promise<CreateImportOutcome> {
  const access = await requireActiveFamily(db, userId);
  requireAiConsent(access);
  const source = normalizeRecipeSource(input.url);

  const [existing] = await db
    .select()
    .from(recipes)
    .where(
      and(
        eq(recipes.familyId, access.familyId),
        eq(recipes.normalizedSourceUrl, source.normalizedSourceUrl),
      ),
    )
    .orderBy(desc(recipes.createdAt))
    .limit(1);

  if (existing) {
    const [existingJob] = await db
      .select()
      .from(recipeImportJobs)
      .where(
        and(
          eq(recipeImportJobs.familyId, access.familyId),
          eq(recipeImportJobs.recipeId, existing.id),
        ),
      )
      .orderBy(desc(recipeImportJobs.createdAt))
      .limit(1);

    if (existing.status === 'published') {
      return {
        result: {
          kind: 'recipe',
          recipeId: existing.id,
          jobId: existingJob?.id ?? null,
        },
        created: false,
      };
    }

    if (!existingJob) {
      const jobId = randomUUID();
      const now = Date.now();
      await db.transaction(async (tx) => {
        await tx.insert(recipeImportJobs).values({
          id: jobId,
          familyId: existing.familyId,
          recipeId: existing.id,
          sourceUrl: source.sourceUrl,
          normalizedSourceUrl: source.normalizedSourceUrl,
          sourceType: source.sourceType,
          sourceDomain: source.sourceDomain,
          targetLocale: access.locale,
          pipelineVersion: CURRENT_RECIPE_PIPELINE_VERSION,
          createdBy: userId,
          status: 'queued',
          stage: 'queued',
          attemptCount: 0,
          createdAt: now,
          updatedAt: now,
        });
      });
      dispatchRecipeJob(jobId, worker);
      return {
        result: { kind: 'import', recipeId: existing.id, jobId },
        created: false,
      };
    }

    const isStale =
      existingJob.targetLocale !== access.locale ||
      existingJob.pipelineVersion !== CURRENT_RECIPE_PIPELINE_VERSION;
    const canRequeue =
      existingJob.status === 'queued' ||
      existingJob.status === 'needs_review' ||
      existingJob.status === 'failed';

    if (isStale && canRequeue) {
      await db
        .update(recipeImportJobs)
        .set({
          targetLocale: access.locale,
          pipelineVersion: CURRENT_RECIPE_PIPELINE_VERSION,
          status: 'queued',
          stage: 'queued',
          leaseToken: null,
          leaseExpiresAt: null,
          lastErrorCode: null,
          lastErrorMessage: null,
          updatedAt: Date.now(),
        })
        .where(eq(recipeImportJobs.id, existingJob.id));
      dispatchRecipeJob(existingJob.id, worker);
    }

    return {
      result: {
        kind: 'import',
        recipeId: existing.id,
        jobId: existingJob.id,
      },
      created: false,
    };
  }

  const now = Date.now();
  const recipeId = randomUUID();
  const jobId = randomUUID();

  await db.transaction(async (tx) => {
    await tx.insert(recipes).values({
      id: recipeId,
      familyId: access.familyId,
      title: '',
      status: 'draft',
      sourceUrl: source.sourceUrl,
      normalizedSourceUrl: source.normalizedSourceUrl,
      sourceType: source.sourceType,
      sourceDomain: source.sourceDomain,
      searchText: '',
      ingredientCount: 0,
      stepCount: 0,
      createdBy: userId,
      updatedBy: userId,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(recipeImportJobs).values({
      id: jobId,
      familyId: access.familyId,
      recipeId,
      sourceUrl: source.sourceUrl,
      normalizedSourceUrl: source.normalizedSourceUrl,
      sourceType: source.sourceType,
      sourceDomain: source.sourceDomain,
      targetLocale: access.locale,
      pipelineVersion: CURRENT_RECIPE_PIPELINE_VERSION,
      createdBy: userId,
      status: 'queued',
      stage: 'queued',
      attemptCount: 0,
      createdAt: now,
      updatedAt: now,
    });
  });

  dispatchRecipeJob(jobId, worker);

  return {
    result: { kind: 'import', recipeId, jobId },
    created: true,
  };
}

/** Re-queues a failed or needs-review import and wakes the worker. */
export async function retryRecipeImport(
  db: Database,
  userId: string,
  jobId: string,
  worker: RecipeWorkerConfig | null,
): Promise<RecipeImportJob> {
  const access = await requireActiveFamily(db, userId);
  requireAiConsent(access);
  const job = await loadJobRow(db, jobId);
  assertFamily(job.familyId, access.familyId);
  const recipe = await loadRecipeRow(db, job.recipeId);
  assertFamily(recipe.familyId, access.familyId);
  assertCanManage(recipe, access.member);

  if (job.status !== 'failed' && job.status !== 'needs_review') {
    throw new AppError(
      409,
      'conflict',
      job.status === 'published'
        ? 'Recipe import is already published'
        : 'Only failed or needs-review imports can be retried',
    );
  }

  const [updated] = await db
    .update(recipeImportJobs)
    .set({
      targetLocale: access.locale,
      pipelineVersion: CURRENT_RECIPE_PIPELINE_VERSION,
      status: 'queued',
      stage: 'queued',
      attemptCount: job.attemptCount + 1,
      leaseToken: null,
      leaseExpiresAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
      updatedAt: Date.now(),
    })
    .where(eq(recipeImportJobs.id, job.id))
    .returning();

  dispatchRecipeJob(job.id, worker);
  return toJobDto(updated);
}

/** Deletes an unpublished import: job + draft recipe + its children. */
export async function discardRecipeImport(
  db: Database,
  userId: string,
  jobId: string,
): Promise<void> {
  const access = await requireActiveFamily(db, userId);
  const job = await loadJobRow(db, jobId);
  assertFamily(job.familyId, access.familyId);
  const recipe = await loadRecipeRow(db, job.recipeId);
  assertFamily(recipe.familyId, access.familyId);
  assertCanManage(recipe, access.member);

  if (recipe.status !== 'draft' || job.status === 'published') {
    throw new AppError(
      409,
      'conflict',
      'Only unpublished recipe imports can be discarded',
    );
  }

  await db.transaction(async (tx) => {
    const children = await childrenFor(tx, recipe.id);
    await deleteTranslations(
      tx,
      recipe.familyId,
      'recipeIngredient',
      children.ingredients.map((row) => row.id),
    );
    await deleteTranslations(
      tx,
      recipe.familyId,
      'recipeStep',
      children.steps.map((row) => row.id),
    );
    await deleteTranslations(tx, recipe.familyId, 'recipe', [recipe.id]);
    // Deleting the recipe cascades its children and import jobs.
    await tx.delete(recipes).where(eq(recipes.id, recipe.id));
  });
}

// ─── Publish + edit + remove ────────────────────────────────────────

/**
 * Publishes a reviewed import: replaces every child row, marks the recipe
 * published, stamps review/edit metadata, and closes the import job.
 */
export async function publishRecipeImport(
  db: Database,
  userId: string,
  jobId: string,
  input: PublishRecipeImportInput,
): Promise<RecipeDetail> {
  const access = await requireActiveFamily(db, userId);
  const job = await loadJobRow(db, jobId);
  assertFamily(job.familyId, access.familyId);
  const recipe = await loadRecipeRow(db, job.recipeId);
  assertFamily(recipe.familyId, access.familyId);
  assertCanManage(recipe, access.member);

  if (job.status === 'published') {
    throw new AppError(409, 'conflict', 'Recipe import is already published');
  }

  const sections = cleanSections(input.sections);
  const title = cleanTitle(input.title);
  const notes = input.notes?.trim() || null;
  const now = Date.now();

  await db.transaction(async (tx) => {
    const flattened = await replaceChildren(tx, recipe, sections, access.locale);
    await tx
      .update(recipes)
      .set({
        title,
        titleLocale: title === recipe.title ? recipe.titleLocale : access.locale,
        notes,
        notesLocale: notes === null ? null : access.locale,
        status: 'published',
        searchText: searchTextFor(title, flattened.ingredients, notes),
        ingredientCount: flattened.ingredients.length,
        stepCount: flattened.steps.length,
        updatedBy: userId,
        updatedAt: now,
        reviewedAt: now,
        manuallyEditedAt: now,
      })
      .where(eq(recipes.id, recipe.id));

    await tx
      .update(recipeImportJobs)
      .set({
        status: 'published',
        stage: 'published',
        leaseToken: null,
        leaseExpiresAt: null,
        updatedAt: now,
      })
      .where(eq(recipeImportJobs.id, job.id));
  });

  const saved = await loadRecipeRow(db, recipe.id);
  return buildDetail(db, saved, access.member);
}

/**
 * Edits title/sections/notes. When `sections` is provided every child row is
 * replaced; otherwise the existing rows are kept and only derived fields are
 * recomputed.
 */
export async function updateRecipe(
  db: Database,
  userId: string,
  recipeId: string,
  input: UpdateRecipeInput,
): Promise<RecipeDetail> {
  const access = await requireActiveFamily(db, userId);
  const recipe = await loadRecipeRow(db, recipeId);
  assertFamily(recipe.familyId, access.familyId);
  assertCanManage(recipe, access.member);

  const title =
    input.title !== undefined ? cleanTitle(input.title) : recipe.title;
  const notes =
    input.notes !== undefined ? (input.notes?.trim() || null) : recipe.notes;
  const sections =
    input.sections !== undefined ? cleanSections(input.sections) : null;

  const existing = sections === null ? await childrenFor(db, recipe.id) : null;
  const flattened = sections
    ? flattenSections(sections)
    : {
        ingredients: existing!.ingredients.map((row) => row.text),
        steps: existing!.steps.map((row) => row.text),
      };

  const now = Date.now();
  await db.transaction(async (tx) => {
    if (sections) {
      await replaceChildren(tx, recipe, sections, access.locale);
    }
    await tx
      .update(recipes)
      .set({
        title,
        titleLocale: title === recipe.title ? recipe.titleLocale : access.locale,
        notes,
        notesLocale: notes === recipe.notes ? recipe.notesLocale : notes && access.locale,
        searchText: searchTextFor(title, flattened.ingredients, notes),
        ingredientCount: flattened.ingredients.length,
        stepCount: flattened.steps.length,
        updatedBy: userId,
        updatedAt: now,
        manuallyEditedAt: now,
      })
      .where(eq(recipes.id, recipe.id));
  });

  const saved = await loadRecipeRow(db, recipe.id);
  return buildDetail(db, saved, access.member);
}

/** Deletes a recipe and cascades its children, import jobs, and cache rows. */
export async function removeRecipe(
  db: Database,
  userId: string,
  recipeId: string,
): Promise<void> {
  const access = await requireActiveFamily(db, userId);
  const recipe = await loadRecipeRow(db, recipeId);
  assertFamily(recipe.familyId, access.familyId);
  assertCanManage(recipe, access.member);

  await db.transaction(async (tx) => {
    const children = await childrenFor(tx, recipe.id);
    await deleteTranslations(
      tx,
      recipe.familyId,
      'recipeIngredient',
      children.ingredients.map((row) => row.id),
    );
    await deleteTranslations(
      tx,
      recipe.familyId,
      'recipeStep',
      children.steps.map((row) => row.id),
    );
    await deleteTranslations(tx, recipe.familyId, 'recipe', [recipe.id]);
    // Children + import jobs are removed by FK cascade.
    await tx.delete(recipes).where(eq(recipes.id, recipe.id));
  });
}
