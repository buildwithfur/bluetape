import { randomUUID } from 'node:crypto';
import { and, asc, eq, gte, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { RecipeOriginal, RecipeSectionInput } from '@bluetape/core/contracts/recipes';
import { RECIPE_LIMITS } from '@bluetape/core/contracts/recipes';
import type { Database } from '../db/client.js';
import {
  contentTranslations,
  files,
  pendingFiles,
  recipeImportJobs,
  recipeIngredients,
  recipes,
  recipeSteps,
} from '../db/schema.js';
import { AppError } from '../lib/errors.js';
import type { R2Storage } from '../storage/r2.js';
import { recipeWorkerFromEnv } from './recipes.js';

/**
 * Recipe-worker callback contract + lease/dispatch sweeper.
 *
 * The Python worker (`worker/bluetape_recipe_worker/client.py`) is unchanged:
 * every path, body field, and response shape here mirrors `convex/http.ts` and
 * `convex/recipes.ts` (`claimJob`/`updateWorkerStage`/`completeWorkerDraft`/
 * `failWorkerJob`). Lease tokens are worker-only secrets and are never part of
 * a client-facing DTO.
 *
 * `services/recipes.ts` keeps its own clean/replace helpers private (they are
 * shared with the review UI); the worker path below mirrors those rules for a
 * payload that arrives from the extraction pipeline instead of a person.
 */

export const RECIPE_WORKER_LEASE_MS = 5 * 60 * 1000;
export const MAX_RECIPE_JOB_ATTEMPTS = 5;
export const MAX_RECIPE_SOURCE_IMAGE_BYTES = 8 * 1024 * 1024;
export const RECIPE_SOURCE_IMAGE_CONTENT_TYPES = [
  'image/avif',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

/** Stages the worker may report; mirrors `workerStageValidator` in Convex. */
export const RECIPE_WORKER_STAGES = [
  'reading_source',
  'reading_caption',
  'transcribing',
  'extracting_recipe',
] as const;

export type RecipeWorkerStage = (typeof RECIPE_WORKER_STAGES)[number];

/** Sweeper batch size; the cron runs every minute or two. */
const SWEEP_BATCH_LIMIT = 20;

type RecipeRow = typeof recipes.$inferSelect;
type RecipeImportJobRow = typeof recipeImportJobs.$inferSelect;

/** Drizzle client surface shared by `db` and a transaction handle. */
type DbExecutor = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;

// ─── Errors ─────────────────────────────────────────────────────────

function staleLease(): AppError {
  return new AppError(409, 'conflict', 'Recipe import lease expired');
}

// ─── Image upload (worker, pre-job) ─────────────────────────────────

function normalizeRecipeImageType(
  value: string | undefined,
): (typeof RECIPE_SOURCE_IMAGE_CONTENT_TYPES)[number] {
  const contentType = (value ?? '').split(';', 1)[0]?.trim().toLowerCase();
  if (
    !(RECIPE_SOURCE_IMAGE_CONTENT_TYPES as readonly string[]).includes(
      contentType,
    )
  ) {
    throw new AppError(
      415,
      'bad_request',
      'Recipe thumbnail must be a supported raster image',
    );
  }
  return contentType as (typeof RECIPE_SOURCE_IMAGE_CONTENT_TYPES)[number];
}

/**
 * Stores the worker's thumbnail in R2 and records a `pending_files` row. The
 * family is unknown at this point in the pipeline, so `files` cannot be written
 * yet (its `family_id` is NOT NULL); `/complete` promotes the row.
 */
export async function uploadRecipeImage(
  db: Database,
  storage: R2Storage,
  input: { contentType: string | undefined; bytes: Uint8Array },
): Promise<{ storageId: string }> {
  const contentType = normalizeRecipeImageType(input.contentType);

  if (input.bytes.byteLength === 0) {
    throw new AppError(400, 'bad_request', 'Recipe thumbnail is empty');
  }
  if (input.bytes.byteLength > MAX_RECIPE_SOURCE_IMAGE_BYTES) {
    throw new AppError(413, 'bad_request', 'Recipe thumbnail is too large');
  }

  const storageId = randomUUID();
  await storage.putObject(storageId, input.bytes, contentType);
  try {
    await db.insert(pendingFiles).values({
      id: storageId,
      contentType,
      size: input.bytes.byteLength,
      createdAt: Date.now(),
    });
  } catch (error) {
    await storage.deleteObject(storageId).catch(() => undefined);
    throw error;
  }

  return { storageId };
}

// ─── Claim ──────────────────────────────────────────────────────────

export interface ClaimedRecipeJob {
  jobId: string;
  recipeId: string;
  sourceUrl: string;
  sourceType: string;
  targetLocale: string;
  leaseToken: string;
}

/**
 * Atomically moves a `queued` job (or one whose lease expired) to `processing`.
 * A single conditional `UPDATE … RETURNING` makes concurrent claims safe: only
 * one caller can win, and everyone else gets `null` like the Convex mutation.
 */
export async function claimRecipeJob(
  db: Database,
  input: { jobId: string; workerId?: string },
  deps: { now?: () => number } = {},
): Promise<ClaimedRecipeJob | null> {
  const now = deps.now?.() ?? Date.now();
  const workerId = input.workerId?.trim() || 'worker';
  const leaseToken = `${workerId}:${randomUUID()}`;

  const [row] = await db
    .update(recipeImportJobs)
    .set({
      status: 'processing',
      stage: 'reading_source',
      leaseToken,
      leaseExpiresAt: now + RECIPE_WORKER_LEASE_MS,
      attemptCount: sql`${recipeImportJobs.attemptCount} + 1`,
      updatedAt: now,
    })
    .where(
      and(
        eq(recipeImportJobs.id, input.jobId),
        or(
          eq(recipeImportJobs.status, 'queued'),
          and(
            eq(recipeImportJobs.status, 'processing'),
            or(
              lt(recipeImportJobs.leaseExpiresAt, now),
              isNull(recipeImportJobs.leaseExpiresAt),
            ),
          ),
        ),
      ),
    )
    .returning();

  if (!row) return null;

  return {
    jobId: row.id,
    recipeId: row.recipeId,
    sourceUrl: row.sourceUrl,
    sourceType: row.sourceType,
    targetLocale: row.targetLocale ?? 'en',
    leaseToken,
  };
}

// ─── Lease validation ───────────────────────────────────────────────

function hasValidLease(
  job: RecipeImportJobRow,
  leaseToken: string,
  now: number,
): boolean {
  return (
    job.status === 'processing' &&
    job.leaseToken === leaseToken &&
    (job.leaseExpiresAt ?? 0) >= now
  );
}

// ─── Stage progress ─────────────────────────────────────────────────

function assertWorkerStage(stage: string): asserts stage is RecipeWorkerStage {
  if (!(RECIPE_WORKER_STAGES as readonly string[]).includes(stage)) {
    throw new AppError(400, 'bad_request', 'Unknown recipe import stage');
  }
}

/**
 * Records a progress stage and renews the lease. A stale/expired token is a
 * conflict: the callback may still succeed later through the sweeper's
 * redispatch, but it must not resurrect a job another worker now owns.
 */
export async function updateWorkerStage(
  db: Database,
  input: { jobId: string; leaseToken: string; stage: string },
  deps: { now?: () => number } = {},
): Promise<void> {
  assertWorkerStage(input.stage);
  const now = deps.now?.() ?? Date.now();

  const updated = await db
    .update(recipeImportJobs)
    .set({
      stage: input.stage,
      leaseExpiresAt: now + RECIPE_WORKER_LEASE_MS,
      updatedAt: now,
    })
    .where(
      and(
        eq(recipeImportJobs.id, input.jobId),
        eq(recipeImportJobs.status, 'processing'),
        eq(recipeImportJobs.leaseToken, input.leaseToken),
        gte(recipeImportJobs.leaseExpiresAt, now),
      ),
    )
    .returning({ id: recipeImportJobs.id });

  if (updated.length === 0) {
    throw staleLease();
  }
}

// ─── Worker payload cleaning ────────────────────────────────────────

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

function cleanItems(values: string[], kind: 'ingredient' | 'step'): string[] {
  const items = values.map((value) => value.trim()).filter(Boolean);
  if (items.length === 0) {
    throw new AppError(400, 'bad_request', `Add at least one ${kind}`);
  }
  if (
    items.length >
    RECIPE_LIMITS[kind === 'ingredient' ? 'ingredients' : 'steps']
  ) {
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
 * Same rules as the review UI's `cleanSections`, but tolerant of the worker's
 * shape: a leading unnamed section carries the flat ingredient list and the
 * named sections carry step groups (mirrors `completeWorkerDraft`).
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

/** Mirrors the Convex handler: step sections plus one flat ingredient block. */
function sectionsFromWorkerPayload(input: {
  sections?: RecipeSectionInput[];
  ingredients?: string[];
  steps?: string[];
}): RecipeSectionInput[] {
  if (input.sections && input.sections.length > 0) {
    return [
      { name: '', ingredients: input.ingredients ?? [], steps: [] },
      ...input.sections,
    ];
  }
  return [{ name: '', ingredients: input.ingredients ?? [], steps: input.steps ?? [] }];
}

// ─── Child replacement + translation invalidation ───────────────────

async function deleteChildTranslations(
  executor: DbExecutor,
  familyId: string,
  entityType: 'recipeIngredient' | 'recipeStep',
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

async function replaceRecipeChildren(
  executor: DbExecutor,
  recipe: Pick<RecipeRow, 'id' | 'familyId'>,
  sections: RecipeSectionInput[],
  sourceLocale: string,
): Promise<{ ingredients: string[]; steps: string[] }> {
  const existingIngredients = await executor
    .select({ id: recipeIngredients.id })
    .from(recipeIngredients)
    .where(eq(recipeIngredients.recipeId, recipe.id));
  const existingSteps = await executor
    .select({ id: recipeSteps.id })
    .from(recipeSteps)
    .where(eq(recipeSteps.recipeId, recipe.id));

  await deleteChildTranslations(
    executor,
    recipe.familyId,
    'recipeIngredient',
    existingIngredients.map((row) => row.id),
  );
  await deleteChildTranslations(
    executor,
    recipe.familyId,
    'recipeStep',
    existingSteps.map((row) => row.id),
  );

  await executor
    .delete(recipeIngredients)
    .where(eq(recipeIngredients.recipeId, recipe.id));
  await executor.delete(recipeSteps).where(eq(recipeSteps.recipeId, recipe.id));

  let ingredientSortOrder = 0;
  let stepSortOrder = 0;
  const ingredientRows: Array<typeof recipeIngredients.$inferInsert> = [];
  const stepRows: Array<typeof recipeSteps.$inferInsert> = [];

  for (const section of sections) {
    for (const text of section.ingredients) {
      ingredientRows.push({
        id: randomUUID(),
        familyId: recipe.familyId,
        recipeId: recipe.id,
        section: section.name || null,
        text,
        sourceLocale,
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
        sourceLocale,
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

// ─── Complete ───────────────────────────────────────────────────────

export interface CompleteWorkerDraftInput {
  jobId: string;
  leaseToken: string;
  title: string;
  sections?: RecipeSectionInput[];
  ingredients?: string[];
  steps?: string[];
  sourceName?: string | null;
  sourceImageUrl?: string | null;
  sourceImageStorageId?: string | null;
  sourceLanguage?: string | null;
  /** The untranslated recipe, sent only when the worker translated it. */
  original?: RecipeOriginal | null;
}

export interface CompleteWorkerDraftDeps {
  now?: () => number;
  /** Only used to delete a replaced thumbnail object after commit. */
  storage?: R2Storage;
}

/**
 * Promotes the worker's finished draft into a reviewable import:
 * pending image → `files` (job family), replace ingredients/steps, write the
 * source metadata, mark the job `needs_review`, and clear the lease.
 *
 * The recipe itself stays `draft`: publishing is the user's review action
 * (`publishRecipeImport`), never the worker's.
 */
export async function completeWorkerDraft(
  db: Database,
  input: CompleteWorkerDraftInput,
  deps: CompleteWorkerDraftDeps = {},
): Promise<{ ok: true }> {
  const now = deps.now?.() ?? Date.now();

  const [job] = await db
    .select()
    .from(recipeImportJobs)
    .where(eq(recipeImportJobs.id, input.jobId))
    .limit(1);
  if (!job || !hasValidLease(job, input.leaseToken, now)) {
    throw staleLease();
  }

  const [recipe] = await db
    .select()
    .from(recipes)
    .where(eq(recipes.id, job.recipeId))
    .limit(1);
  if (!recipe) {
    throw new AppError(404, 'not_found', 'Recipe draft not found');
  }

  const title = cleanTitle(input.title);
  const sections = cleanSections(sectionsFromWorkerPayload(input));

  const imageStorageId = input.sourceImageStorageId?.trim() || null;
  const imageSourceUrl = input.sourceImageUrl?.trim() || null;
  const sourceName = input.sourceName?.trim() || null;
  const sourceLanguage = input.sourceLanguage?.trim() || null;

  // The worker may only reference an image it uploaded (pending) or one that
  // already belongs to this household (idempotent retry). A storage ID alone is
  // never trust: it must resolve inside the job's family.
  if (imageStorageId) {
    const [pending] = await db
      .select({ id: pendingFiles.id })
      .from(pendingFiles)
      .where(eq(pendingFiles.id, imageStorageId))
      .limit(1);
    if (!pending) {
      const [existing] = await db
        .select({ id: files.id, familyId: files.familyId })
        .from(files)
        .where(eq(files.id, imageStorageId))
        .limit(1);
      if (!existing || existing.familyId !== job.familyId) {
        throw new AppError(400, 'bad_request', 'Recipe image not found');
      }
    }
  }

  const previousImageStorageId = recipe.sourceImageStorageId;

  await db.transaction(async (tx) => {
    // Claim the lease inside the transaction first: it serializes concurrent
    // completions and guarantees the callback still owns the job.
    const claimed = await tx
      .update(recipeImportJobs)
      .set({
        status: 'needs_review',
        stage: 'needs_review',
        leaseToken: null,
        leaseExpiresAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(recipeImportJobs.id, job.id),
          eq(recipeImportJobs.status, 'processing'),
          eq(recipeImportJobs.leaseToken, input.leaseToken),
          gte(recipeImportJobs.leaseExpiresAt, now),
        ),
      )
      .returning({ id: recipeImportJobs.id });
    if (claimed.length === 0) {
      throw staleLease();
    }

    if (imageStorageId) {
      await promotePendingFile(tx, imageStorageId, job.familyId);
    }

    const flattened = await replaceRecipeChildren(
      tx,
      recipe,
      sections,
      job.targetLocale ?? 'en',
    );

    const imagePatch = imageStorageId
      ? { sourceImageStorageId: imageStorageId, sourceImageUrl: null }
      : imageSourceUrl
        ? { sourceImageStorageId: null, sourceImageUrl: imageSourceUrl }
        : {};

    await tx
      .update(recipes)
      .set({
        title,
        titleLocale: input.original ? (job.targetLocale ?? 'en') : sourceLanguage,
        sourceName,
        sourceLanguage,
        original: input.original ?? null,
        ...imagePatch,
        searchText: `${title}\n${flattened.ingredients.join('\n')}`.toLowerCase(),
        ingredientCount: flattened.ingredients.length,
        stepCount: flattened.steps.length,
        updatedAt: now,
      })
      .where(eq(recipes.id, recipe.id));
  });

  // Best-effort cleanup of a thumbnail the new draft replaced (Convex deletes
  // the old storage object the same way). Never fails the callback.
  if (
    previousImageStorageId &&
    previousImageStorageId !== imageStorageId &&
    (imageStorageId || imageSourceUrl)
  ) {
    await db
      .delete(files)
      .where(eq(files.id, previousImageStorageId))
      .catch(() => undefined);
    if (deps.storage) {
      await deps.storage
        .deleteObject(previousImageStorageId)
        .catch(() => undefined);
    }
  }

  return { ok: true };
}

/**
 * Moves a `pending_files` row into `files` under the job's family. Idempotent:
 * a retried complete with the same storage ID leaves the existing row alone.
 */
async function promotePendingFile(
  executor: DbExecutor,
  storageId: string,
  familyId: string,
): Promise<void> {
  const [pending] = await executor
    .select()
    .from(pendingFiles)
    .where(eq(pendingFiles.id, storageId))
    .limit(1);
  if (!pending) return;

  await executor
    .insert(files)
    .values({
      id: pending.id,
      key: pending.id,
      familyId,
      uploadedBy: null,
      contentType: pending.contentType,
      size: pending.size,
      status: 'ready',
      createdAt: pending.createdAt,
    })
    .onConflictDoNothing();

  await executor.delete(pendingFiles).where(eq(pendingFiles.id, pending.id));
}

// ─── Fail ───────────────────────────────────────────────────────────

export interface FailWorkerJobInput {
  jobId: string;
  leaseToken: string;
  errorCode: string;
  message: string;
}

/**
 * Marks the job failed when the caller still holds its lease. A mismatched
 * token is ignored (Convex returns `null`); the worker's failure report is
 * best-effort and must not mask the original extraction error.
 */
export async function failWorkerJob(
  db: Database,
  input: FailWorkerJobInput,
  deps: { now?: () => number } = {},
): Promise<void> {
  const now = deps.now?.() ?? Date.now();

  await db
    .update(recipeImportJobs)
    .set({
      status: 'failed',
      stage: 'failed',
      leaseToken: null,
      leaseExpiresAt: null,
      lastErrorCode: input.errorCode.slice(0, 100),
      lastErrorMessage: input.message.slice(0, 500),
      updatedAt: now,
    })
    .where(
      and(
        eq(recipeImportJobs.id, input.jobId),
        eq(recipeImportJobs.leaseToken, input.leaseToken),
      ),
    );
}

// ─── Dispatch / lease sweeper ───────────────────────────────────────

export interface SweepRecipeJobsOptions {
  /** Overrides `RECIPE_WORKER_URL`; pass `null` with `workerSecret` to disable. */
  workerUrl?: string | null;
  workerSecret?: string | null;
  fetch?: typeof fetch;
  now?: () => number;
  limit?: number;
}

export interface SweepRecipeJobsResult {
  /** Wake-up calls accepted by the worker. */
  redispatched: number;
  /** Expired leases returned to `queued`. */
  expiredLeases: number;
  /** Jobs that exhausted their attempt budget and were marked failed. */
  failed: number;
  /** Candidates left alone (no worker config, claim race, dispatch error). */
  skipped: number;
}

const EMPTY_SWEEP: SweepRecipeJobsResult = {
  redispatched: 0,
  expiredLeases: 0,
  failed: 0,
  skipped: 0,
};

function resolveWorkerConfig(
  options: SweepRecipeJobsOptions,
): { url: string; secret: string } | null {
  if (options.workerUrl !== undefined || options.workerSecret !== undefined) {
    const url = options.workerUrl?.trim().replace(/\/+$/, '') ?? '';
    const secret = options.workerSecret?.trim() ?? '';
    return url && secret ? { url, secret } : null;
  }
  return recipeWorkerFromEnv();
}

function logSweep(
  level: 'warn' | 'error',
  msg: string,
  detail: Record<string, unknown>,
): void {
  console[level](JSON.stringify({ level, msg, ...detail }));
}

/**
 * Re-dispatches queued jobs and expired leases to the Railway worker. The job
 * row is the durable queue: the worker claims through the authenticated
 * callback, so dispatch is a best-effort wake-up, not a second state machine.
 *
 * - Expired `processing` leases return to `queued` (the old token is dead).
 * - A job that has already been claimed `MAX_RECIPE_JOB_ATTEMPTS` times is
 *   marked failed instead of being dispatched forever.
 * - Every dispatched candidate gets exactly one `POST /jobs/recipe` per sweep;
 *   the cap is checked against `attempt_count`, never incremented here.
 */
export async function sweepRecipeJobs(
  db: Database,
  options: SweepRecipeJobsOptions = {},
): Promise<SweepRecipeJobsResult> {
  const worker = resolveWorkerConfig(options);
  const now = options.now?.() ?? Date.now();
  const limit = Math.max(
    1,
    Math.min(options.limit ?? SWEEP_BATCH_LIMIT, 100),
  );

  if (!worker) {
    logSweep('warn', 'recipe_sweep_skipped', {
      reason: 'recipe_worker_not_configured',
    });
    return { ...EMPTY_SWEEP };
  }

  const fetchImpl = options.fetch ?? fetch;
  const result: SweepRecipeJobsResult = { ...EMPTY_SWEEP };

  const candidates = await db
    .select()
    .from(recipeImportJobs)
    .where(
      or(
        eq(recipeImportJobs.status, 'queued'),
        and(
          eq(recipeImportJobs.status, 'processing'),
          or(
            lt(recipeImportJobs.leaseExpiresAt, now),
            isNull(recipeImportJobs.leaseExpiresAt),
          ),
        ),
      ),
    )
    .orderBy(asc(recipeImportJobs.createdAt))
    .limit(limit);

  for (const job of candidates) {
    if (job.attemptCount >= MAX_RECIPE_JOB_ATTEMPTS) {
      const failed = await db
        .update(recipeImportJobs)
        .set({
          status: 'failed',
          stage: 'failed',
          leaseToken: null,
          leaseExpiresAt: null,
          lastErrorCode: 'attempts_exhausted',
          lastErrorMessage: 'The recipe worker did not finish this import',
          updatedAt: now,
        })
        .where(
          and(
            eq(recipeImportJobs.id, job.id),
            or(
              eq(recipeImportJobs.status, 'queued'),
              and(
                eq(recipeImportJobs.status, 'processing'),
                or(
                  lt(recipeImportJobs.leaseExpiresAt, now),
                  isNull(recipeImportJobs.leaseExpiresAt),
                ),
              ),
            ),
          ),
        )
        .returning({ id: recipeImportJobs.id });
      if (failed.length > 0) result.failed += 1;
      else result.skipped += 1;
      continue;
    }

    if (job.status === 'processing') {
      const released = await db
        .update(recipeImportJobs)
        .set({
          status: 'queued',
          stage: 'queued',
          leaseToken: null,
          leaseExpiresAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(recipeImportJobs.id, job.id),
            eq(recipeImportJobs.status, 'processing'),
            or(
              lt(recipeImportJobs.leaseExpiresAt, now),
              isNull(recipeImportJobs.leaseExpiresAt),
            ),
          ),
        )
        .returning({ id: recipeImportJobs.id });
      if (released.length === 0) {
        result.skipped += 1;
        continue;
      }
      result.expiredLeases += 1;
    }

    try {
      const response = await fetchImpl(`${worker.url}/jobs/recipe`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${worker.secret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ jobId: job.id }),
      });
      if (response.ok) {
        result.redispatched += 1;
      } else {
        logSweep('error', 'recipe_sweep_dispatch_failed', {
          jobId: job.id,
          status: response.status,
        });
        result.skipped += 1;
      }
    } catch (error) {
      logSweep('error', 'recipe_sweep_dispatch_failed', {
        jobId: job.id,
        error: error instanceof Error ? error.message : String(error),
      });
      result.skipped += 1;
    }
  }

  return result;
}
