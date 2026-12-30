import type { Database } from './db/client.js';
import { runAlarms } from './services/alarmDelivery.js';
import {
  sweepRecipeJobs as sweepRecipeJobsImpl,
  type SweepRecipeJobsOptions,
  type SweepRecipeJobsResult,
} from './services/recipeJobs.js';
import {
  processPendingTranslations as processPendingTranslationsImpl,
  type ProcessTranslationResult,
  type TranslationServiceDeps,
} from './services/translations.js';

/**
 * Cron entry points (plan §5.5).
 *
 * This module only exposes the jobs: it never schedules intervals or timers.
 * `index.ts`/the platform scheduler decides when to call `runCron` (the plan's
 * two-minute tick on Workers, or an external scheduler against the Node server).
 */
export type { SweepRecipeJobsOptions, SweepRecipeJobsResult };

/**
 * Re-dispatches queued recipe imports and expired worker leases. Worker
 * configuration is resolved from `RECIPE_WORKER_URL`/`RECIPE_WORKER_SECRET`
 * unless the caller injects it (tests, handler wiring).
 */
export function sweepRecipeJobs(
  db: Database,
  options: SweepRecipeJobsOptions = {},
): Promise<SweepRecipeJobsResult> {
  return sweepRecipeJobsImpl(db, options);
}

/** Drains at most `limit` (default 5, max 40) pending translation rows. */
export function processPendingTranslations(
  db: Database,
  options: { limit?: number } = {},
  deps: TranslationServiceDeps = {},
): Promise<ProcessTranslationResult> {
  return processPendingTranslationsImpl(db, options, deps);
}

/** The alarm clock needs its own, faster tick. */
export { runAlarms };

export interface CronRunResult {
  recipes: SweepRecipeJobsResult;
  translations: ProcessTranslationResult;
}

/** One scheduler tick: both background jobs, independently observable. */
export async function runCron(
  db: Database,
  options: {
    recipe?: SweepRecipeJobsOptions;
    translation?: { limit?: number };
  } = {},
): Promise<CronRunResult> {
  const recipes = await sweepRecipeJobs(db, options.recipe);
  const translations = await processPendingTranslations(
    db,
    options.translation,
  );
  return { recipes, translations };
}
