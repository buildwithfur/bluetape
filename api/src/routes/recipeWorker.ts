import { Hono } from 'hono';
import { z } from 'zod';
import { RECIPE_LIMITS, recipeOriginalSchema } from '@bluetape/core/contracts/recipes';
import type { Database } from '../db/client.js';
import type { AppEnv } from '../auth/middleware.js';
import { AppError } from '../lib/errors.js';
import { parseJsonBody } from '../lib/validate.js';
import type { R2Storage } from '../storage/r2.js';
import {
  claimRecipeJob,
  completeWorkerDraft,
  failWorkerJob,
  MAX_RECIPE_SOURCE_IMAGE_BYTES,
  RECIPE_WORKER_STAGES,
  updateWorkerStage,
  uploadRecipeImage,
} from '../services/recipeJobs.js';

export interface RecipeWorkerRoutesOptions {
  /** R2 bucket used by `/upload-image` (the same instance as the file routes). */
  storage: R2Storage;
  /**
   * Bearer secret. Defaults to `process.env.RECIPE_WORKER_SECRET`; when it is
   * absent every callback is a 401 (fail closed), exactly like Convex.
   */
  secret?: string | null;
}

/** Mount this sub-app at `/recipe-worker` (paths below are relative). */
export const RECIPE_WORKER_ROUTE_PREFIX = '/recipe-worker';

const workerStageSchema = z.enum(RECIPE_WORKER_STAGES);

const claimBodySchema = z.object({
  jobId: z.string().min(1).max(200),
  workerId: z.string().max(200).optional(),
});

const stageBodySchema = z.object({
  jobId: z.string().min(1).max(200),
  leaseToken: z.string().min(1).max(500),
  stage: workerStageSchema,
});

const sectionSchema = z.object({
  name: z.string().max(RECIPE_LIMITS.sectionName).default(''),
  ingredients: z
    .array(z.string().max(RECIPE_LIMITS.ingredientLength))
    .default([]),
  steps: z.array(z.string().max(RECIPE_LIMITS.stepLength)).default([]),
});

const completeBodySchema = z.object({
  jobId: z.string().min(1).max(200),
  leaseToken: z.string().min(1).max(500),
  title: z.string().max(RECIPE_LIMITS.title),
  sections: z.array(sectionSchema).max(100).optional(),
  ingredients: z.array(z.string()).max(RECIPE_LIMITS.ingredients).optional(),
  steps: z.array(z.string()).max(RECIPE_LIMITS.steps).optional(),
  sourceName: z.string().max(200).nullable().optional(),
  sourceImageUrl: z.string().max(2000).nullable().optional(),
  sourceImageStorageId: z.string().max(200).nullable().optional(),
  sourceLanguage: z.string().max(35).nullable().optional(),
  original: recipeOriginalSchema.nullable().optional(),
});

const failBodySchema = z.object({
  jobId: z.string().min(1).max(200),
  leaseToken: z.string().min(1).max(500),
  errorCode: z.string().max(200).default('processing_failed'),
  message: z.string().max(5000).default(''),
});

/**
 * Constant-time comparison. Length is folded into the result rather than
 * short-circuiting, so an attacker cannot learn the secret's length by timing.
 */
function constantTimeEqual(left: string, right: string): boolean {
  const max = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < max; index += 1) {
    difference |=
      (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}

/**
 * Recipe-worker callbacks, mounted at `/recipe-worker`.
 *
 * The Python worker authenticates with `Authorization: Bearer
 * $RECIPE_WORKER_SECRET` on every path; there is no user session, cookie, or
 * `familyId` input. Wire it from `index.ts`:
 *
 * ```ts
 * if (fileStorage) {
 *   app.route(
 *     RECIPE_WORKER_ROUTE_PREFIX,
 *     createRecipeWorkerRoutes(db, { storage: fileStorage }),
 *   );
 * }
 * ```
 */
export function createRecipeWorkerRoutes(
  db: Database,
  options: RecipeWorkerRoutesOptions,
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const secret = (
    options.secret !== undefined
      ? options.secret
      : process.env.RECIPE_WORKER_SECRET
  )?.trim();

  routes.use('*', async (c, next) => {
    const header = c.req.header('authorization');
    const provided = header?.startsWith('Bearer ') ? header.slice(7) : '';
    if (!secret || !provided || !constantTimeEqual(secret, provided)) {
      throw new AppError(
        401,
        'unauthorized',
        'Invalid recipe worker credentials',
      );
    }
    await next();
  });

  routes.post('/upload-image', async (c) => {
    const declaredLength = Number(c.req.header('content-length') ?? '0');
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_RECIPE_SOURCE_IMAGE_BYTES
    ) {
      throw new AppError(413, 'bad_request', 'Recipe thumbnail is too large');
    }

    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const { storageId } = await uploadRecipeImage(db, options.storage, {
      contentType: c.req.header('content-type'),
      bytes,
    });
    return c.json({ storageId });
  });

  routes.post('/claim', async (c) => {
    const body = await parseJsonBody(c, claimBodySchema);
    const job = await claimRecipeJob(db, {
      jobId: body.jobId,
      workerId: body.workerId ?? 'worker',
    });
    return c.json(job);
  });

  routes.post('/stage', async (c) => {
    const body = await parseJsonBody(c, stageBodySchema);
    await updateWorkerStage(db, body);
    return c.json({ ok: true });
  });

  routes.post('/complete', async (c) => {
    const body = await parseJsonBody(c, completeBodySchema);
    await completeWorkerDraft(db, body, { storage: options.storage });
    return c.json({ ok: true });
  });

  routes.post('/fail', async (c) => {
    const body = await parseJsonBody(c, failBodySchema);
    await failWorkerJob(db, body);
    return c.json({ ok: true });
  });

  return routes;
}
